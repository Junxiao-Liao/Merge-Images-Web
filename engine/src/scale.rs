use image::{DynamicImage, imageops::FilterType};

pub fn scale_image(img: &DynamicImage, new_width: u32, new_height: u32) -> DynamicImage {
    assert!(
        new_width > 0 && new_height > 0,
        "Scale dimensions must be non-zero"
    );

    let current_width = img.width();
    let current_height = img.height();

    if current_width == new_width && current_height == new_height {
        return img.clone();
    }

    img.resize_exact(new_width, new_height, FilterType::Lanczos3)
}
