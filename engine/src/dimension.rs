use crate::types::Direction;

pub fn compute_target_dimension(dimensions: &[(u32, u32)], direction: Direction) -> u32 {
    if dimensions.is_empty() {
        return 0;
    }

    match direction {
        Direction::Vertical => dimensions.iter().map(|(w, _)| *w).max().unwrap_or(0),
        Direction::Horizontal => dimensions.iter().map(|(_, h)| *h).max().unwrap_or(0),
    }
}

pub fn compute_scaled_dimensions(
    width: u32,
    height: u32,
    target: u32,
    direction: Direction,
) -> (u32, u32) {
    if width == 0 || height == 0 || target == 0 {
        return (0, 0);
    }

    match direction {
        Direction::Vertical => {
            let scale = target as f64 / width as f64;
            let new_height = round_half_up(height as f64 * scale);
            (target, new_height.max(1))
        }
        Direction::Horizontal => {
            let scale = target as f64 / height as f64;
            let new_width = round_half_up(width as f64 * scale);
            (new_width.max(1), target)
        }
    }
}

fn round_half_up(value: f64) -> u32 {
    (value + 0.5).floor() as u32
}

pub fn compute_output_size(scaled_dimensions: &[(u32, u32)], direction: Direction) -> (u64, u64) {
    if scaled_dimensions.is_empty() {
        return (0, 0);
    }

    match direction {
        Direction::Vertical => {
            let width = scaled_dimensions
                .iter()
                .map(|(w, _)| *w as u64)
                .max()
                .unwrap_or(0);
            let height: u64 = scaled_dimensions.iter().map(|(_, h)| *h as u64).sum();
            (width, height)
        }
        Direction::Horizontal => {
            let width: u64 = scaled_dimensions.iter().map(|(w, _)| *w as u64).sum();
            let height = scaled_dimensions
                .iter()
                .map(|(_, h)| *h as u64)
                .max()
                .unwrap_or(0);
            (width, height)
        }
    }
}
