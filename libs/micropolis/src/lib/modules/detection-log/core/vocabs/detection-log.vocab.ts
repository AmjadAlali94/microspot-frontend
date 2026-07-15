// Detection-log feature vocabulary (§14). Feature-specific copy only — shared
// verbs (Back/Search/Close/All cameras/Engine states) come from COMMON.
export const en = {
  DETECTION_LOG: {
    TITLE: 'Detection log',
    SUBTITLE: 'Search every detection across your cameras',
    LIVE: 'Live',
    LIVE_TIP: 'New detections stream in automatically',
    TUNE: 'Tune',
    TUNE_TIP: 'Tune AI values on every camera at once (testing)',
    SORT: 'Sort',
    // Sort pill labels (server-side sort of the log)
    SORT_LBL: {
      NEWEST: 'Latest',
      LIVE: 'Live first',
      KNOWN: 'Known first',
      VISITS: 'Most visits',
    },
    SEARCH_PLACEHOLDER:
      'Search a name, plate, colour, vehicle… e.g. Mostafa, blue, D 3421',
    CLEAR: 'Clear',
    // Entity tabs
    PEOPLE: 'People',
    VEHICLES: 'Vehicles',
    OBJECTS: 'Objects',
    ANIMALS: 'Animals',
    SOON: 'soon',
    // Attribute panel
    CLOTHING_COLOURS: 'Clothing colours',
    UPPER_COLOUR: 'Upper colour',
    LOWER_COLOUR: 'Lower colour',
    COMING_SOON: 'Coming soon',
    AGE: 'Age',
    HEADWEAR: 'Headwear',
    BEHAVIOUR: 'Behaviour',
    VEHICLE_TYPE: 'Vehicle type',
    COLOUR: 'Colour',
    VEHICLE_COLOUR: 'Vehicle colour',
    TIP: 'Tip',
    PLATE_TIP: 'Type a plate number straight into the search box.',
    // Active filters
    ACTIVE: 'Active:',
    CLEAR_ALL: 'Clear all',
    // Results
    DETECTIONS: 'detections',
    UPDATING: 'updating',
    ERR_LEGACY:
      'The running engine predates the detection log — restart the Microspot engine once to activate it.',
    ERR_OFFLINE:
      'Engine offline — start the Microspot engine to browse detections.',
    EMPTY: 'No detections match. Loosen the filters or widen the time range.',
    LOAD_MORE: 'Load more',
    // Detection card
    SAVED_PERSON: 'Saved person',
    LIVE_BADGE: 'LIVE',
    // Time popup
    QUICK_RANGE: 'Quick range',
    CUSTOM_RANGE: 'Custom range',
    APPLY_CUSTOM: 'Apply custom',
    // Cameras popup
    CAMS_WITH_DETECTIONS: 'Cameras with detections',
    NO_CAMS: 'No detections recorded yet',
    DONE: 'Done',
    // Colours popup
    SELECT_COLOURS: 'Select colours',
    NONE: 'None',
    // Tune popup
    TUNE_TITLE: 'Tune ALL cameras — testing',
    TUNE_NOTE:
      'Applies to every camera immediately. Watch the log to judge the values.',
    APPLY_ALL: 'Apply to all cameras',
    // Detection card — dynamic getters (titles, colour lines, chips, meta)
    UNKNOWN_PERSON: 'Unknown person',
    VEHICLE: 'Vehicle',
    UPPER_DESC: 'Upper {{c}}',
    LOWER_DESC: 'Lower {{c}}',
    VEHICLE_DESC: 'Vehicle {{c}}',
    VEHICLE_COLOUR_DESC: '{{c}} vehicle',
    VISIT_ONE: '{{n}} visit',
    VISIT_MANY: '{{n}} visits',
    SEEN_ONE: 'Seen {{n}} time',
    SEEN_MANY: 'Seen {{n}} times',
    N_CAMS: '{{n}} cams',
    N_CAMERAS: '{{n}} cameras',
    ONGOING: 'ongoing',
    DUR_SEC: '{{n}}s',
    DUR_MIN_SEC: '{{m}}m {{s}}s',
    REGULAR_TODAY: 'Regular today',
    SINCE: 'Since {{d}}',
    // Fixed colour vocab (12). DISPLAY-ONLY — the stored/filter value stays English.
    COLOR: {
      BLACK: 'Black',
      WHITE: 'White',
      GRAY: 'Gray',
      RED: 'Red',
      GREEN: 'Green',
      BLUE: 'Blue',
      YELLOW: 'Yellow',
      ORANGE: 'Orange',
      PURPLE: 'Purple',
      PINK: 'Pink',
      BROWN: 'Brown',
      BEIGE: 'Beige',
    },
    // Vehicle classes. DISPLAY-ONLY — the stored/filter value stays English.
    VCLASS: {
      CAR: 'Car',
      MOTORCYCLE: 'Motorcycle',
      BUS: 'Bus',
      TRUCK: 'Truck',
    },
    // Time-range labels (shared: filter-bar pill + time popup chips)
    TIME_RANGE: {
      TODAY: 'Today',
      YESTERDAY: 'Yesterday',
      LAST_7D: 'Last 7 days',
      LAST_30D: 'Last 30 days',
      ALL_TIME: 'All time',
      CUSTOM: 'Custom',
    },
    // Tune popup — slider labels + status messages
    TUNE_LBL: {
      PERSON_CONF: 'Person confidence',
      FACE_THRESH: 'Face match strictness',
      FACE_HZ: 'Recognition rate',
      FACE_DET: 'Face detector resolution',
    },
    APPLYING: 'Applying…',
    TUNE_LEGACY: 'Engine restart needed for this feature.',
    TUNE_APPLIED: '✓ Applied to {{n}} cameras — live now.',
    TUNE_FAILED: 'Failed: {{e}}',
    TUNE_UNREACHABLE: 'Engine unreachable.',
  },
} as const;

export const ar = {
  DETECTION_LOG: {
    TITLE: 'سجل الكشف',
    SUBTITLE: 'ابحث في كل كشف عبر كاميراتك',
    LIVE: 'مباشر',
    LIVE_TIP: 'الكشوفات الجديدة تُبثّ تلقائياً',
    TUNE: 'ضبط',
    TUNE_TIP: 'اضبط قيم الذكاء على كل الكاميرات دفعة واحدة (اختبار)',
    SORT: 'ترتيب',
    // Sort pill labels (server-side sort of the log)
    SORT_LBL: {
      NEWEST: 'الأحدث',
      LIVE: 'المباشر أولاً',
      KNOWN: 'المعروفون أولاً',
      VISITS: 'الأكثر زيارات',
    },
    SEARCH_PLACEHOLDER:
      'ابحث باسم أو لوحة أو لون أو مركبة… مثلاً مصطفى، أزرق، D 3421',
    CLEAR: 'مسح',
    // Entity tabs
    PEOPLE: 'الأشخاص',
    VEHICLES: 'المركبات',
    OBJECTS: 'الأجسام',
    ANIMALS: 'الحيوانات',
    SOON: 'قريباً',
    // Attribute panel
    CLOTHING_COLOURS: 'ألوان الملابس',
    UPPER_COLOUR: 'اللون العلوي',
    LOWER_COLOUR: 'اللون السفلي',
    COMING_SOON: 'قريباً',
    AGE: 'العمر',
    HEADWEAR: 'غطاء الرأس',
    BEHAVIOUR: 'السلوك',
    VEHICLE_TYPE: 'نوع المركبة',
    COLOUR: 'اللون',
    VEHICLE_COLOUR: 'لون المركبة',
    TIP: 'تلميح',
    PLATE_TIP: 'اكتب رقم اللوحة مباشرةً في مربع البحث.',
    // Active filters
    ACTIVE: 'المفعّلة:',
    CLEAR_ALL: 'مسح الكل',
    // Results
    DETECTIONS: 'كشف',
    UPDATING: 'يتحدّث',
    ERR_LEGACY:
      'المحرّك الشغّال أقدم من سجل الكشف — أعد تشغيل محرّك مايكروسبوت مرّة واحدة لتفعيله.',
    ERR_OFFLINE: 'المحرّك غير متصل — شغّل محرّك مايكروسبوت لتصفّح الكشوفات.',
    EMPTY: 'لا كشوفات مطابقة. خفّف المرشّحات أو وسّع النطاق الزمني.',
    LOAD_MORE: 'تحميل المزيد',
    // Detection card
    SAVED_PERSON: 'شخص محفوظ',
    LIVE_BADGE: 'مباشر',
    // Time popup
    QUICK_RANGE: 'نطاق سريع',
    CUSTOM_RANGE: 'نطاق مخصّص',
    APPLY_CUSTOM: 'تطبيق المخصّص',
    // Cameras popup
    CAMS_WITH_DETECTIONS: 'الكاميرات ذات الكشوفات',
    NO_CAMS: 'لا كشوفات مسجّلة بعد',
    DONE: 'تمّ',
    // Colours popup
    SELECT_COLOURS: 'اختر الألوان',
    NONE: 'لا شيء',
    // Tune popup
    TUNE_TITLE: 'ضبط كل الكاميرات — اختبار',
    TUNE_NOTE: 'يُطبَّق على كل كاميرا فوراً. راقب السجل لتقدير القيم.',
    APPLY_ALL: 'تطبيق على كل الكاميرات',
    // Detection card — dynamic getters (titles, colour lines, chips, meta)
    UNKNOWN_PERSON: 'شخص غير معروف',
    VEHICLE: 'مركبة',
    UPPER_DESC: 'علوي {{c}}',
    LOWER_DESC: 'سفلي {{c}}',
    VEHICLE_DESC: 'مركبة {{c}}',
    VEHICLE_COLOUR_DESC: 'مركبة {{c}}',
    VISIT_ONE: 'زيارة واحدة',
    VISIT_MANY: '{{n}} زيارات',
    SEEN_ONE: 'شوهد مرة واحدة',
    SEEN_MANY: 'شوهد {{n}} مرات',
    N_CAMS: '{{n}} كاميرات',
    N_CAMERAS: '{{n}} كاميرات',
    ONGOING: 'جارٍ',
    DUR_SEC: '{{n}}ث',
    DUR_MIN_SEC: '{{m}}د {{s}}ث',
    REGULAR_TODAY: 'زائر معتاد اليوم',
    SINCE: 'منذ {{d}}',
    // Fixed colour vocab (12). DISPLAY-ONLY — the stored/filter value stays English.
    COLOR: {
      BLACK: 'أسود',
      WHITE: 'أبيض',
      GRAY: 'رمادي',
      RED: 'أحمر',
      GREEN: 'أخضر',
      BLUE: 'أزرق',
      YELLOW: 'أصفر',
      ORANGE: 'برتقالي',
      PURPLE: 'بنفسجي',
      PINK: 'زهري',
      BROWN: 'بني',
      BEIGE: 'بيج',
    },
    // Vehicle classes. DISPLAY-ONLY — the stored/filter value stays English.
    VCLASS: {
      CAR: 'سيارة',
      MOTORCYCLE: 'دراجة نارية',
      BUS: 'حافلة',
      TRUCK: 'شاحنة',
    },
    // Time-range labels (shared: filter-bar pill + time popup chips)
    TIME_RANGE: {
      TODAY: 'اليوم',
      YESTERDAY: 'أمس',
      LAST_7D: 'آخر ٧ أيام',
      LAST_30D: 'آخر ٣٠ يوماً',
      ALL_TIME: 'كل الوقت',
      CUSTOM: 'مخصّص',
    },
    // Tune popup — slider labels + status messages
    TUNE_LBL: {
      PERSON_CONF: 'ثقة كشف الشخص',
      FACE_THRESH: 'صرامة مطابقة الوجه',
      FACE_HZ: 'معدّل التعرّف',
      FACE_DET: 'دقة كاشف الوجه',
    },
    APPLYING: 'جارٍ التطبيق…',
    TUNE_LEGACY: 'يلزم إعادة تشغيل المحرّك لهذه الميزة.',
    TUNE_APPLIED: '✓ طُبّق على {{n}} كاميرات — مباشر الآن.',
    TUNE_FAILED: 'فشل: {{e}}',
    TUNE_UNREACHABLE: 'المحرّك غير قابل للوصول.',
  },
} as const;
