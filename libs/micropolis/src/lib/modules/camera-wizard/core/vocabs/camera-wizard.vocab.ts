// Camera-wizard feature vocabulary (§14). Feature-specific copy only — shared
// verbs (Cancel/Save/Back/Camera…) come from COMMON. Example/technical values
// (RTSP/IP/port sample placeholders, codec names, resolutions) stay untranslated.
export const en = {
  CAMERA_WIZARD: {
    // mode-pick
    WHERE_TITLE: 'Where is this camera?',
    WHERE_HINT:
      "Pick the environment first. We'll then guide you to the exact spot.",
    INDOOR: 'Indoor',
    INDOOR_DESC:
      'Inside a building — pick the building, floor, and an exact point.',
    OUTDOOR: 'Outdoor',
    SOON: 'soon',
    OUTDOOR_DESC: 'Parks, sports, beaches, playgrounds, plazas, parking.',
    ROAD: 'Road',
    ROAD_DESC: 'Streets, highways, tunnels — drop a camera on any road.',

    // location-pick
    SEARCH_PLACE_ROAD: 'Search a place or road…',
    CLEAR: 'Clear',
    NO_RESULTS_FOR: 'No results for',
    SELECTED_BUILDING: 'Selected building',
    USE_THIS_BUILDING: 'Use this building',
    // location-pick — guide banner (env-dependent)
    GUIDE_TITLE_ROAD: 'Pick a location on a road',
    GUIDE_TITLE_BUILDING: 'Pick the building',
    GUIDE_SUB_ROAD: 'Tap anywhere on a highlighted road to drop the camera',
    GUIDE_SUB_BUILDING:
      'Search the list, or tap the building on the map and confirm',

    // building-list
    SEARCH_BUILDING: 'Search building by name or ID…',
    NO_BUILDINGS: 'No buildings match.',
    UNNAMED: '— unnamed —',
    MORE_REFINE: 'more — refine your search',
    PLACES_ROADS: 'Places & roads on the map',

    // camera-wizard root
    ADD_CAMERA: 'Add camera',
    // camera-wizard root — step subtitle (env-dependent)
    SUBTITLE_PICK_TYPE: '— pick a type',
    SUBTITLE_PICK_LOCATION: '— pick a location',
    SUBTITLE_PICK_BUILDING: '— pick a building',
    SUBTITLE_PICK_FLOOR: '— pick a floor',
    SUBTITLE_PLACE_CAMERA: '— place the camera',

    // camera-drawer — header + stepper
    NAME_THIS_CAMERA: 'Name this camera',
    LOCATION: 'Location',
    DIRECTION: 'Direction',
    SETUP: 'Setup',
    AI: 'AI',
    CAMERA_NAME: 'Camera name',
    CAMERA_NAME_PH: 'e.g. Lobby East',

    // camera-drawer — direction step
    SIDE_VIEW_TILT: 'Side view — Tilt',
    TOP_VIEW_COMPASS: 'Top view — Compass & Coverage',
    TILT: 'Tilt',
    TILT_HINT: '0° level · + up · − down',
    HFOV: 'Horizontal FOV',
    HFOV_HINT: 'Wider = more area',
    VFOV: 'Vertical FOV',
    VFOV_HINT: 'Taller = more height',
    DIRECTION_COMPASS: 'Direction (Compass)',
    COMPASS_HINT: 'N · E · S · W',

    // camera-drawer — setup step
    HAVE_RTSP: 'Already have an RTSP URL?',
    PARSED: 'Parsed',
    RTSP_PASTE_HINT: "Paste it here and we'll fill in the fields below.",
    OR_FILL_MANUALLY: 'or fill in manually',
    CAMERA_CONNECTION: 'Camera connection',
    IP_ADDRESS: 'IP address',
    PORT: 'Port',
    STREAM_PATH: 'Stream path',
    USERNAME: 'Username',
    PASSWORD: 'Password',
    RTSP_PREVIEW_EMPTY: 'Fill in the fields above to generate the URL',
    CODEC: 'Codec',
    STATUS_ONLINE: 'Online',
    STATUS_CHECKING: 'Checking...',
    STATUS_OFFLINE: 'Offline',
    PROXY_UNREACHABLE: 'Could not reach proxy',
    PROXY_UNREACHABLE_SUB:
      'No RTSP proxy found on ports 8765–8785 — make sure the engine is running.',
    LIVE: 'LIVE',
    // camera-drawer — setup step: connection test button
    TEST_CONNECTION: 'Test connection',
    TESTING: 'Testing...',
    YOUTUBE_READY: 'YouTube ready',
    RETEST_CONNECTION: 'Re-test connection',

    // camera-drawer — AI step: People
    PEOPLE: 'People',
    PEOPLE_DETECTION: 'People detection',
    PEOPLE_DETECTION_DESC:
      'Master switch — boxes, tracking and counting on this camera',
    PERSON_CONFIDENCE: 'Person confidence',
    PERSON_CONFIDENCE_HINT: 'Raise to drop weak detections',
    CLOTHING_COLOURS: 'Clothing colours',
    CLOTHING_COLOURS_DESC:
      'Reads upper & lower garment colours — powers colour search',
    CLOTHING_CONFIDENCE: 'Clothing confidence',
    CLOTHING_CONFIDENCE_HINT: 'Confidence bar for clothing items',
    COLOUR_POSE: 'Body-aware colour (Pose)',
    COLOUR_POSE_DESC: 'Sharper colours using body pose — light extra load',
    COLOUR_SAM: 'Pixel-accurate colour (SAM2)',
    COLOUR_SAM_DESC: 'Most precise isolation — heaviest option',
    FACE_RECOGNITION: 'Face recognition',
    FACE_RECOGNITION_DESC: 'Names people from your trained face database',
    MATCH_STRICTNESS: 'Match strictness',
    MATCH_STRICTNESS_HINT: 'Higher = stricter, fewer false matches',
    RECOGNITION_RATE: 'Recognition rate',
    RECOGNITION_RATE_HINT: 'Face checks per second on this camera',
    DETECTOR_RESOLUTION: 'Detector resolution',
    DETECTOR_RESOLUTION_HINT:
      'Higher finds smaller & farther faces (background deep scan) — heavier on the machine',
    BODY_REID: 'Body recognition (Re-ID)',
    BODY_REID_DESC:
      'Re-identifies people by body & clothing when no face is visible',

    // camera-drawer — AI step: Vehicles
    VEHICLES: 'Vehicles',
    VEHICLE_DETECTION: 'Vehicle detection',
    VEHICLE_DETECTION_DESC: 'Master switch — cars, motorcycles, buses, trucks',
    VEHICLE_CONFIDENCE: 'Vehicle confidence',
    VEHICLE_CONFIDENCE_HINT:
      'Raise to drop false vehicles on signs / machinery',
    MIN_VEHICLE_SIZE: 'Min vehicle size',
    MIN_VEHICLE_SIZE_HINT: 'Of the frame — drops tiny far-away false positives',
    TYPES_TO_DETECT: 'Types to detect',
    // vehicle classes — DISPLAY ONLY (values stay the English literals sent to
    // the engine as vehicle_classes; only the shown label is translated)
    VCLASS: {
      CAR: 'Car',
      MOTORCYCLE: 'Motorcycle',
      BUS: 'Bus',
      TRUCK: 'Truck',
    },
    VEHICLE_COLOUR: 'Vehicle colour',
    VEHICLE_COLOUR_DESC: "Reads each vehicle's colour — powers colour search",
    FINE_VEHICLE_TYPES: 'Fine vehicle types',
    FINE_VEHICLE_TYPES_DESC: 'Splits cars into SUV, pickup, van…',
    LPR: 'License plate (LPR)',
    LPR_DESC: 'Reads plate numbers — searchable in the detection log',

    // camera-drawer — AI step: Recording
    RECORDING: 'Recording',
    SMART_RECORDING: 'Smart recording',
    SMART_RECORDING_DESC:
      'Records clips only while people are in frame — auto-deletes after ~2 days',

    // camera-drawer — footer
    NEXT: 'Next',
    CHECKING_CAMERA: 'Checking camera…',
  },
} as const;

export const ar = {
  CAMERA_WIZARD: {
    // mode-pick
    WHERE_TITLE: 'أين هذه الكاميرا؟',
    WHERE_HINT: 'اختر البيئة أولاً، ثم سنرشدك إلى الموقع بالضبط.',
    INDOOR: 'داخلي',
    INDOOR_DESC: 'داخل مبنى — اختر المبنى والطابق ونقطة محدّدة.',
    OUTDOOR: 'خارجي',
    SOON: 'قريباً',
    OUTDOOR_DESC: 'الحدائق والملاعب والشواطئ وساحات اللعب والمواقف.',
    ROAD: 'طريق',
    ROAD_DESC: 'الشوارع والطرق السريعة والأنفاق — ضع كاميرا على أي طريق.',

    // location-pick
    SEARCH_PLACE_ROAD: 'ابحث عن مكان أو طريق…',
    CLEAR: 'مسح',
    NO_RESULTS_FOR: 'لا نتائج لـ',
    SELECTED_BUILDING: 'المبنى المحدّد',
    USE_THIS_BUILDING: 'استخدم هذا المبنى',
    // location-pick — guide banner (env-dependent)
    GUIDE_TITLE_ROAD: 'اختر موقعاً على طريق',
    GUIDE_TITLE_BUILDING: 'اختر المبنى',
    GUIDE_SUB_ROAD: 'انقر أي مكان على طريق مميّز لإسقاط الكاميرا',
    GUIDE_SUB_BUILDING: 'ابحث في القائمة، أو انقر المبنى على الخريطة وأكّد',

    // building-list
    SEARCH_BUILDING: 'ابحث عن مبنى بالاسم أو المعرّف…',
    NO_BUILDINGS: 'لا مبانٍ مطابقة.',
    UNNAMED: '— بلا اسم —',
    MORE_REFINE: 'المزيد — نقّح بحثك',
    PLACES_ROADS: 'أماكن وطرق على الخريطة',

    // camera-wizard root
    ADD_CAMERA: 'إضافة كاميرا',
    // camera-wizard root — step subtitle (env-dependent)
    SUBTITLE_PICK_TYPE: '— اختر نوعاً',
    SUBTITLE_PICK_LOCATION: '— اختر موقعاً',
    SUBTITLE_PICK_BUILDING: '— اختر مبنى',
    SUBTITLE_PICK_FLOOR: '— اختر طابقاً',
    SUBTITLE_PLACE_CAMERA: '— ضع الكاميرا',

    // camera-drawer — header + stepper
    NAME_THIS_CAMERA: 'سمِّ هذه الكاميرا',
    LOCATION: 'الموقع',
    DIRECTION: 'الاتجاه',
    SETUP: 'الإعداد',
    AI: 'الذكاء الاصطناعي',
    CAMERA_NAME: 'اسم الكاميرا',
    CAMERA_NAME_PH: 'مثال: اللوبي الشرقي',

    // camera-drawer — direction step
    SIDE_VIEW_TILT: 'منظر جانبي — الميل',
    TOP_VIEW_COMPASS: 'منظر علوي — البوصلة والتغطية',
    TILT: 'الميل',
    TILT_HINT: 'صفر° مستوٍ · + للأعلى · − للأسفل',
    HFOV: 'مجال الرؤية الأفقي',
    HFOV_HINT: 'أوسع = مساحة أكبر',
    VFOV: 'مجال الرؤية العمودي',
    VFOV_HINT: 'أطول = ارتفاع أكبر',
    DIRECTION_COMPASS: 'الاتجاه (البوصلة)',
    COMPASS_HINT: 'شمال · شرق · جنوب · غرب',

    // camera-drawer — setup step
    HAVE_RTSP: 'لديك رابط RTSP جاهز؟',
    PARSED: 'تم التحليل',
    RTSP_PASTE_HINT: 'الصقه هنا وسنملأ الحقول أدناه.',
    OR_FILL_MANUALLY: 'أو املأ الحقول يدوياً',
    CAMERA_CONNECTION: 'اتصال الكاميرا',
    IP_ADDRESS: 'عنوان IP',
    PORT: 'المنفذ',
    STREAM_PATH: 'مسار البث',
    USERNAME: 'اسم المستخدم',
    PASSWORD: 'كلمة المرور',
    RTSP_PREVIEW_EMPTY: 'املأ الحقول أعلاه لتوليد الرابط',
    CODEC: 'الترميز',
    STATUS_ONLINE: 'متصل',
    STATUS_CHECKING: 'جارٍ الفحص...',
    STATUS_OFFLINE: 'غير متصل',
    PROXY_UNREACHABLE: 'تعذّر الوصول إلى الوسيط',
    PROXY_UNREACHABLE_SUB:
      'لم يُعثر على وسيط RTSP على المنافذ 8765–8785 — تأكّد من أن المحرّك يعمل.',
    LIVE: 'مباشر',
    // camera-drawer — setup step: connection test button
    TEST_CONNECTION: 'اختبار الاتصال',
    TESTING: 'جارٍ الاختبار...',
    YOUTUBE_READY: 'يوتيوب جاهز',
    RETEST_CONNECTION: 'أعِد اختبار الاتصال',

    // camera-drawer — AI step: People
    PEOPLE: 'الأشخاص',
    PEOPLE_DETECTION: 'كشف الأشخاص',
    PEOPLE_DETECTION_DESC:
      'المفتاح الرئيسي — المربّعات والتتبّع والعدّ على هذه الكاميرا',
    PERSON_CONFIDENCE: 'ثقة كشف الشخص',
    PERSON_CONFIDENCE_HINT: 'ارفعها لإسقاط الكشوفات الضعيفة',
    CLOTHING_COLOURS: 'ألوان الملابس',
    CLOTHING_COLOURS_DESC:
      'يقرأ ألوان الملابس العلوية والسفلية — يشغّل البحث بالألوان',
    CLOTHING_CONFIDENCE: 'ثقة كشف الملابس',
    CLOTHING_CONFIDENCE_HINT: 'شريط الثقة لعناصر الملابس',
    COLOUR_POSE: 'لون مدرك للجسم (الوضعية)',
    COLOUR_POSE_DESC: 'ألوان أدقّ باستخدام وضعية الجسم — حِمل إضافي خفيف',
    COLOUR_SAM: 'لون دقيق بالبكسل (SAM2)',
    COLOUR_SAM_DESC: 'أدقّ عزل — الخيار الأثقل',
    FACE_RECOGNITION: 'التعرّف على الوجه',
    FACE_RECOGNITION_DESC: 'يسمّي الأشخاص من قاعدة الوجوه المدرَّبة لديك',
    MATCH_STRICTNESS: 'صرامة المطابقة',
    MATCH_STRICTNESS_HINT: 'أعلى = أكثر صرامة، مطابقات خاطئة أقل',
    RECOGNITION_RATE: 'معدّل التعرّف',
    RECOGNITION_RATE_HINT: 'عدد فحوص الوجه في الثانية على هذه الكاميرا',
    DETECTOR_RESOLUTION: 'دقّة الكاشف',
    DETECTOR_RESOLUTION_HINT:
      'الأعلى يجد وجوهاً أصغر وأبعد (فحص عميق بالخلفية) — أثقل على الجهاز',
    BODY_REID: 'التعرّف على الجسم (إعادة التعرّف)',
    BODY_REID_DESC: 'يعيد التعرّف على الأشخاص بالجسم والملابس عند غياب الوجه',

    // camera-drawer — AI step: Vehicles
    VEHICLES: 'المركبات',
    VEHICLE_DETECTION: 'كشف المركبات',
    VEHICLE_DETECTION_DESC:
      'المفتاح الرئيسي — السيارات والدرّاجات والحافلات والشاحنات',
    VEHICLE_CONFIDENCE: 'ثقة كشف المركبة',
    VEHICLE_CONFIDENCE_HINT:
      'ارفعها لإسقاط المركبات الخاطئة على اللافتات / الآليات',
    MIN_VEHICLE_SIZE: 'أدنى حجم للمركبة',
    MIN_VEHICLE_SIZE_HINT:
      'من الإطار — يُسقط الإيجابيات الخاطئة الصغيرة البعيدة',
    TYPES_TO_DETECT: 'الأنواع المراد كشفها',
    // vehicle classes — DISPLAY ONLY (values stay the English literals sent to
    // the engine as vehicle_classes; only the shown label is translated)
    VCLASS: {
      CAR: 'سيارة',
      MOTORCYCLE: 'درّاجة نارية',
      BUS: 'حافلة',
      TRUCK: 'شاحنة',
    },
    VEHICLE_COLOUR: 'لون المركبة',
    VEHICLE_COLOUR_DESC: 'يقرأ لون كل مركبة — يشغّل البحث بالألوان',
    FINE_VEHICLE_TYPES: 'أنواع المركبات الدقيقة',
    FINE_VEHICLE_TYPES_DESC: 'يقسّم السيارات إلى دفع رباعي وبيك أب وفان…',
    LPR: 'لوحة الترخيص (LPR)',
    LPR_DESC: 'يقرأ أرقام اللوحات — قابلة للبحث في سجل الكشف',

    // camera-drawer — AI step: Recording
    RECORDING: 'التسجيل',
    SMART_RECORDING: 'التسجيل الذكي',
    SMART_RECORDING_DESC:
      'يسجّل المقاطع فقط أثناء وجود أشخاص في الإطار — يُحذف تلقائياً بعد نحو يومين',

    // camera-drawer — footer
    NEXT: 'التالي',
    CHECKING_CAMERA: 'جارٍ فحص الكاميرا…',
  },
} as const;
