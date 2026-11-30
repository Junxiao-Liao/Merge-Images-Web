use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    #[default]
    Vertical,
    Horizontal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct BackgroundColor {
    pub r: u8,
    pub g: u8,
    pub b: u8,
    pub a: u8,
}

impl Default for BackgroundColor {
    fn default() -> Self {
        BackgroundColor {
            r: 255,
            g: 255,
            b: 255,
            a: 255,
        }
    }
}

impl BackgroundColor {
    pub fn new(r: u8, g: u8, b: u8, a: u8) -> Self {
        BackgroundColor { r, g, b, a }
    }

    pub fn white() -> Self {
        Self::default()
    }

    pub fn black() -> Self {
        BackgroundColor {
            r: 0,
            g: 0,
            b: 0,
            a: 255,
        }
    }

    pub fn transparent() -> Self {
        BackgroundColor {
            r: 0,
            g: 0,
            b: 0,
            a: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MergeOptions {
    #[serde(default)]
    pub direction: Direction,
    #[serde(default)]
    pub background: BackgroundColor,
    #[serde(default = "default_overlap_sensitivity")]
    pub overlap_sensitivity: u8,
}

impl Default for MergeOptions {
    fn default() -> Self {
        MergeOptions {
            direction: Direction::default(),
            background: BackgroundColor::default(),
            overlap_sensitivity: default_overlap_sensitivity(),
        }
    }
}

fn default_overlap_sensitivity() -> u8 {
    35
}
