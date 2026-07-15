// Recordings feature vocabulary (§14). Feature-specific copy only — shared
// verbs (Refresh/Delete/Play/Camera/Loading/Engine states) come from COMMON.
export const en = {
  RECORDINGS: {
    RECORDINGS: 'Recordings',
    RELOAD_TIP: 'Reload from the engine',
    CLEAN_THUMBS: 'Clean thumbnails',
    CLEAN_THUMBS_TIP: 'Delete thumbnail files nothing references anymore',
    DELETE_ALL_TIP: 'Delete every recorded clip',
    STORAGE_MANAGEMENT: 'Storage management — every recorded clip',
    START: 'Start',
    DURATION: 'Duration',
    SIZE: 'Size',
    FILE_MISSING: 'file missing',
    EMPTY:
      'No recordings yet — turn on Recording globally in the controller, or per camera in its AI settings.',
    DELETE_SELECTED: 'Delete selected',
    CLIPS: 'clips',
    ERR_LEGACY:
      'The running engine predates storage management — restart the Microspot engine once.',
    ERR_OFFLINE:
      'Engine offline — start the Microspot engine to manage recordings.',
    STATS: {
      FREE_DISK: 'Free disk space',
      RECORDED_CLIPS: 'Recorded clips',
      THUMBNAILS: 'Thumbnails',
      DATABASES: 'Databases',
    },
    PLAYER: {
      LIVE: 'LIVE',
      LOOKING: 'Looking for the recording…',
      SPOTLIGHT: 'Spotlight',
      ON: 'ON',
      OFF: 'OFF',
      NO_REC: 'No recording covers this moment',
      NO_REC_HINT: '(recording was off, or the clip was purged)',
      ENGINE_UNREACHABLE: 'Engine unreachable',
    },
  },
} as const;

export const ar = {
  RECORDINGS: {
    RECORDINGS: 'التسجيلات',
    RELOAD_TIP: 'إعادة التحميل من المحرّك',
    CLEAN_THUMBS: 'تنظيف الصور المصغّرة',
    CLEAN_THUMBS_TIP: 'حذف الصور المصغّرة اليتيمة',
    DELETE_ALL_TIP: 'حذف كل المقاطع المسجّلة',
    STORAGE_MANAGEMENT: 'إدارة التخزين — كل مقطع مسجّل',
    START: 'البداية',
    DURATION: 'المدّة',
    SIZE: 'الحجم',
    FILE_MISSING: 'الملف مفقود',
    EMPTY:
      'لا تسجيلات بعد — فعّل التسجيل عامّاً من لوحة التحكّم، أو لكل كاميرا من إعدادات الذكاء الخاصة بها.',
    DELETE_SELECTED: 'حذف المحدّد',
    CLIPS: 'مقطع',
    ERR_LEGACY:
      'المحرّك الشغّال أقدم من إدارة التخزين — أعد تشغيل محرّك مايكروسبوت مرّة واحدة.',
    ERR_OFFLINE: 'المحرّك غير متصل — شغّل محرّك مايكروسبوت لإدارة التسجيلات.',
    STATS: {
      FREE_DISK: 'مساحة القرص الحرة',
      RECORDED_CLIPS: 'المقاطع المسجّلة',
      THUMBNAILS: 'الصور المصغّرة',
      DATABASES: 'قواعد البيانات',
    },
    PLAYER: {
      LIVE: 'مباشر',
      LOOKING: 'جارٍ البحث عن التسجيل…',
      SPOTLIGHT: 'تسليط الضوء',
      ON: 'تشغيل',
      OFF: 'إيقاف',
      NO_REC: 'لا يوجد تسجيل يغطّي هذه اللحظة',
      NO_REC_HINT: '(كان التسجيل متوقّفاً، أو حُذف المقطع)',
      ENGINE_UNREACHABLE: 'المحرّك غير قابل للوصول',
    },
  },
} as const;
