/** All tunable defaults for VoxelGrab v1 — see docs/TODO.md §3 */

export const CAPTURE_DURATION_MS = 12000
export const FRAME_INTERVAL_MS = 150
export const BG_STABLE_MS = 1000
export const BG_STABLE_FRAMES = 10
export const BG_VARIANCE_THRESHOLD = 5
export const LAB_THRESHOLD = 25
export const MORPH_KERNEL = 3
export const MIN_BLOB_AREA_PX = 5000
export const BLOB_STABLE_MS = 500
export const OBJECT_DETECTED_DELAY_MS = 500
export const VOXEL_RESOLUTION = 64
export const BOUNDING_BOX_SIZE = [0.2, 0.2, 0.2]
export const WORKING_DISTANCE_M = 0.3
export const FOV_HORIZONTAL_DEG = 65
export const PINCH_RATIO = 0.35
export const HAND_LOST_MS = 200
export const SCALE_MIN = 0.2
export const SCALE_MAX = 3.0
export const FRACTURE_GROUPS = 4
export const EXPLODE_DURATION_MS = 500
export const EXPLODE_DISTANCE = 0.05
export const INTERACTION_PLANE_Z = 0
export const DEFAULT_SPAWN_POS = [0, 0, -0.5]
export const SHELF_SCREEN_WIDTH_RATIO = 0.15
export const HAND_TRACKING_FPS = 24
export const EDGE_TINT = '#1a4a8a'
export const VIDEO_WIDTH = 640
export const VIDEO_HEIGHT = 480

// YOLO11n-seg config
export const YOLO_MODEL_PATH = '/models/best.onnx'
export const YOLO_INPUT_SIZE = 640
export const YOLO_CONF_THRESHOLD = 0.5
export const YOLO_IOU_THRESHOLD = 0.45
export const YOLO_TOP_K = 100
export const YOLO_DETECT_INTERVAL_MS = 200
export const YOLO_NUM_CLASSES = 80
export const YOLO_NUM_MASK_COEFFS = 32
export const YOLO_MASK_RESOLUTION = 160
export const YOLO_PERSON_CLASS_ID = 0

// Hand subtractor config
export const HAND_MASK_DILATE_KERNEL = 7
export const HAND_PALM_RADIUS_RATIO = 0.08

// Detection-first state machine
export const OBJECT_LOCK_DELAY_MS = 500
export const OBJECT_CONFIRM_DELAY_MS = 3500
