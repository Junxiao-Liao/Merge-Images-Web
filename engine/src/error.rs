use std::fmt;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MergeError {
    NoImages,

    DecodeError {
        index: usize,

        file_name: Option<String>,

        message: String,
    },

    EncodeError {
        message: String,
    },
}

impl fmt::Display for MergeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            MergeError::NoImages => {
                write!(f, "No images provided")
            }
            MergeError::DecodeError {
                index,
                file_name,
                message,
            } => {
                write!(f, "Failed to decode image at index {}: {}", index, message)?;
                if let Some(name) = file_name {
                    write!(f, " (file: {})", name)?;
                }
                Ok(())
            }
            MergeError::EncodeError { message } => {
                write!(f, "Failed to encode output: {}", message)
            }
        }
    }
}

impl std::error::Error for MergeError {}

impl MergeError {
    pub fn code(&self) -> &'static str {
        match self {
            MergeError::NoImages => "NO_IMAGES",
            MergeError::DecodeError { .. } => "DECODE_FAILED",
            MergeError::EncodeError { .. } => "INTERNAL_ERROR",
        }
    }
}
