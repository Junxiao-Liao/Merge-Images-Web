use image::{DynamicImage, ImageReader, Rgba, RgbaImage};
use std::io::Cursor;

use crate::dimension::{compute_output_size, compute_scaled_dimensions, compute_target_dimension};
use crate::error::MergeError;
use crate::exif::{extract_orientation, normalize_orientation};
use crate::scale::scale_image;
use crate::types::{BackgroundColor, Direction, MergeOptions};

fn decode_image(bytes: &[u8]) -> Result<DynamicImage, String> {
    let reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|e| e.to_string())?;
    reader.decode().map_err(|e| e.to_string())
}

pub fn merge(images_data: Vec<Vec<u8>>, options: MergeOptions) -> Result<Vec<u8>, MergeError> {
    if images_data.is_empty() {
        return Err(MergeError::NoImages);
    }

    let mut decoded_images: Vec<DynamicImage> = Vec::with_capacity(images_data.len());
    for (index, data) in images_data.iter().enumerate() {
        match decode_image(data) {
            Ok(img) => {
                let orientation = extract_orientation(data);
                decoded_images.push(normalize_orientation(img, orientation));
            }
            Err(message) => {
                return Err(MergeError::DecodeError {
                    index,
                    file_name: None,
                    message,
                });
            }
        }
    }

    let dimensions: Vec<(u32, u32)> = decoded_images
        .iter()
        .map(|img| (img.width(), img.height()))
        .collect();
    let target = compute_target_dimension(&dimensions, options.direction);
    if target == 0 {
        return Err(MergeError::NoImages);
    }
    let scaled_dimensions: Vec<(u32, u32)> = dimensions
        .iter()
        .map(|(w, h)| compute_scaled_dimensions(*w, *h, target, options.direction))
        .collect();
    let (output_width, output_height) = compute_output_size(&scaled_dimensions, options.direction);
    if output_width > u32::MAX as u64 || output_height > u32::MAX as u64 {
        return Err(MergeError::EncodeError {
            message: "Output dimensions exceed supported size".to_string(),
        });
    }
    let output_width = output_width as u32;
    let output_height = output_height as u32;
    let scaled_images: Vec<DynamicImage> = decoded_images
        .iter()
        .zip(scaled_dimensions.iter())
        .map(|(img, (w, h))| scale_image(img, *w, *h))
        .collect();
    let mut output = RgbaImage::from_pixel(
        output_width,
        output_height,
        Rgba([
            options.background.r,
            options.background.g,
            options.background.b,
            options.background.a,
        ]),
    );

    let mut offset: u32 = 0;
    for (img, (w, h)) in scaled_images.iter().zip(scaled_dimensions.iter()) {
        let rgba_img = img.to_rgba8();
        match options.direction {
            Direction::Vertical => {
                let x_offset = (output_width - w) / 2;
                composite_image(
                    &mut output,
                    &rgba_img,
                    x_offset,
                    offset,
                    &options.background,
                );
                offset += h;
            }
            Direction::Horizontal => {
                let y_offset = (output_height - h) / 2;
                composite_image(
                    &mut output,
                    &rgba_img,
                    offset,
                    y_offset,
                    &options.background,
                );
                offset += w;
            }
        }
    }

    let mut output_bytes: Vec<u8> = Vec::new();
    let encoder = image::codecs::png::PngEncoder::new(&mut output_bytes);
    DynamicImage::ImageRgba8(output)
        .write_with_encoder(encoder)
        .map_err(|e| MergeError::EncodeError {
            message: e.to_string(),
        })?;
    Ok(output_bytes)
}

fn composite_image(
    dest: &mut RgbaImage,
    src: &RgbaImage,
    x_offset: u32,
    y_offset: u32,
    background: &BackgroundColor,
) {
    for (x, y, pixel) in src.enumerate_pixels() {
        let dest_x = x_offset + x;
        let dest_y = y_offset + y;
        if dest_x < dest.width() && dest_y < dest.height() {
            dest.put_pixel(dest_x, dest_y, blend_with_background(*pixel, background));
        }
    }
}

fn blend_with_background(pixel: Rgba<u8>, background: &BackgroundColor) -> Rgba<u8> {
    let alpha = pixel[3] as f32 / 255.0;
    if alpha >= 1.0 {
        return pixel;
    }
    if alpha <= 0.0 {
        return Rgba([background.r, background.g, background.b, background.a]);
    }
    let blend = |fg: u8, bg: u8| -> u8 {
        ((fg as f32 * alpha) + (bg as f32 * (1.0 - alpha))).round() as u8
    };
    Rgba([
        blend(pixel[0], background.r),
        blend(pixel[1], background.g),
        blend(pixel[2], background.b),
        background.a,
    ])
}
