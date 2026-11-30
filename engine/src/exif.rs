use image::DynamicImage;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Orientation {
    #[default]
    Normal = 1,

    FlipHorizontal = 2,

    Rotate180 = 3,

    FlipVertical = 4,

    Rotate90FlipH = 5,

    Rotate90 = 6,

    Rotate270FlipH = 7,

    Rotate270 = 8,
}

impl From<u16> for Orientation {
    fn from(value: u16) -> Self {
        match value {
            1 => Orientation::Normal,
            2 => Orientation::FlipHorizontal,
            3 => Orientation::Rotate180,
            4 => Orientation::FlipVertical,
            5 => Orientation::Rotate90FlipH,
            6 => Orientation::Rotate90,
            7 => Orientation::Rotate270FlipH,
            8 => Orientation::Rotate270,
            _ => Orientation::Normal,
        }
    }
}

pub fn extract_orientation(bytes: &[u8]) -> Orientation {
    if bytes.len() < 2 || bytes[0] != 0xFF || bytes[1] != 0xD8 {
        return Orientation::Normal;
    }

    parse_jpeg_exif(bytes).unwrap_or(Orientation::Normal)
}

fn parse_jpeg_exif(bytes: &[u8]) -> Option<Orientation> {
    let mut pos = 2;

    while pos + 4 <= bytes.len() {
        if bytes[pos] != 0xFF {
            return None;
        }

        let marker = bytes[pos + 1];

        if marker == 0xFF {
            pos += 1;
            continue;
        }

        if marker == 0xD9 || marker == 0xDA {
            return None;
        }

        if pos + 4 > bytes.len() {
            return None;
        }
        let length = u16::from_be_bytes([bytes[pos + 2], bytes[pos + 3]]) as usize;

        if marker == 0xE1 {
            let segment_start = pos + 4;
            let segment_end = pos + 2 + length;
            if segment_end <= bytes.len() {
                let segment = &bytes[segment_start..segment_end];
                if let Some(orientation) = parse_exif_segment(segment) {
                    return Some(orientation);
                }
            }
        }

        pos += 2 + length;
    }

    None
}

fn parse_exif_segment(segment: &[u8]) -> Option<Orientation> {
    if segment.len() < 14 || &segment[0..6] != b"Exif\0\0" {
        return None;
    }

    let tiff_data = &segment[6..];

    let (is_little_endian, ifd_offset) = parse_tiff_header(tiff_data)?;

    parse_ifd_for_orientation(tiff_data, ifd_offset as usize, is_little_endian)
}

fn parse_tiff_header(data: &[u8]) -> Option<(bool, u32)> {
    if data.len() < 8 {
        return None;
    }

    let is_little_endian = match &data[0..2] {
        b"II" => true,
        b"MM" => false,
        _ => return None,
    };

    let read_u16 = |offset: usize| -> u16 {
        if is_little_endian {
            u16::from_le_bytes([data[offset], data[offset + 1]])
        } else {
            u16::from_be_bytes([data[offset], data[offset + 1]])
        }
    };

    let read_u32 = |offset: usize| -> u32 {
        if is_little_endian {
            u32::from_le_bytes([
                data[offset],
                data[offset + 1],
                data[offset + 2],
                data[offset + 3],
            ])
        } else {
            u32::from_be_bytes([
                data[offset],
                data[offset + 1],
                data[offset + 2],
                data[offset + 3],
            ])
        }
    };

    if read_u16(2) != 42 {
        return None;
    }

    let ifd_offset = read_u32(4);
    Some((is_little_endian, ifd_offset))
}

const ORIENTATION_TAG: u16 = 0x0112;

fn parse_ifd_for_orientation(
    data: &[u8],
    ifd_offset: usize,
    is_little_endian: bool,
) -> Option<Orientation> {
    if ifd_offset + 2 > data.len() {
        return None;
    }

    let read_u16 = |offset: usize| -> u16 {
        if is_little_endian {
            u16::from_le_bytes([data[offset], data[offset + 1]])
        } else {
            u16::from_be_bytes([data[offset], data[offset + 1]])
        }
    };

    let entry_count = read_u16(ifd_offset) as usize;
    let entries_start = ifd_offset + 2;

    for i in 0..entry_count {
        let entry_offset = entries_start + i * 12;
        if entry_offset + 12 > data.len() {
            break;
        }

        let tag = read_u16(entry_offset);

        if tag == ORIENTATION_TAG {
            let value = read_u16(entry_offset + 8);
            return Some(Orientation::from(value));
        }
    }

    None
}

pub fn normalize_orientation(img: DynamicImage, orientation: Orientation) -> DynamicImage {
    match orientation {
        Orientation::Normal => img,
        Orientation::FlipHorizontal => img.fliph(),
        Orientation::Rotate180 => img.rotate180(),
        Orientation::FlipVertical => img.flipv(),
        Orientation::Rotate90FlipH => img.rotate90().fliph(),
        Orientation::Rotate90 => img.rotate90(),
        Orientation::Rotate270FlipH => img.rotate270().fliph(),
        Orientation::Rotate270 => img.rotate270(),
    }
}
