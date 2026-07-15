// Shared vocabulary — cross-feature words (§14 pattern; a COMMON scope keeps the
// per-feature vocabs from re-declaring the same verbs). en + ar, both `as const`.
export const en = {
  COMMON: {
    REFRESH: 'Refresh',
    DELETE: 'Delete',
    DELETE_ALL: 'Delete all',
    PLAY: 'Play',
    CANCEL: 'Cancel',
    SAVE: 'Save',
    CLOSE: 'Close',
    BACK: 'Back',
    SEARCH: 'Search',
    CAMERA: 'Camera',
    CAMERAS: 'Cameras',
    ALL_CAMERAS: 'All cameras',
    LOADING: '…Loading',
    ENGINE_OFFLINE: 'Engine offline',
    ENGINE_RESTART: 'Engine needs a restart',
  },
} as const;

export const ar = {
  COMMON: {
    REFRESH: 'تحديث',
    DELETE: 'حذف',
    DELETE_ALL: 'حذف الكل',
    PLAY: 'تشغيل',
    CANCEL: 'إلغاء',
    SAVE: 'حفظ',
    CLOSE: 'إغلاق',
    BACK: 'رجوع',
    SEARCH: 'بحث',
    CAMERA: 'كاميرا',
    CAMERAS: 'الكاميرات',
    ALL_CAMERAS: 'كل الكاميرات',
    LOADING: '…تحميل',
    ENGINE_OFFLINE: 'المحرّك غير متصل',
    ENGINE_RESTART: 'المحرّك بحاجة لإعادة تشغيل',
  },
} as const;
