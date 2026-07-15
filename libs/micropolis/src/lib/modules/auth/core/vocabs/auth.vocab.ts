// Auth feature vocabulary (§14) — the boot/ignition screen + sign-in card.
// Readout templates carry {{n}}/{{m}}/{{s}} placeholders; getWordTranslate is
// key-only, so consumers string-replace the placeholders manually.
export const en = {
  AUTH: {
    // Boot column
    SYSTEM_SERVICES: 'System Services',
    INITIALIZING: 'Initializing…',
    POWERING_ON: 'Powering on…',
    POWERING_ON_X: 'Powering on {{s}}…',
    ALL_READY: 'All systems ready',
    ALL_ONLINE: 'All systems online',
    ENGINE_OFFLINE_LOCAL: 'Engine offline — local mode',
    ATTENTION: 'Attention needed',
    // Tiles
    TILE_CORE: 'Core Services',
    TILE_DB: 'Database & Storage',
    TILE_MAPS: 'Maps & Localization',
    TILE_VIDEO: 'Video & Recording',
    TILE_AI: 'AI & Analytics',
    TILE_IDENT: 'Identity & Tracking',
    // Tile end-slot states
    NOT_RUNNING: 'Not running',
    FAILED: 'Failed',
    READY: 'Ready',
    // Tile readouts (live numbers)
    N_CAMERAS: '{{n}} cameras',
    RECORDS_MB: '{{n}} records · {{m}} MB',
    N_POSITIONS: '{{n}} camera positions',
    STREAMS_CLIPS: '{{n}} streams · {{m}} clips',
    MODELS_READY: '{{n}} of {{m}} models ready',
    LOADING_MODELS: 'Loading models…',
    PEOPLE_TRACKED: '{{n}} people tracked',
    // Sign-in card
    WELCOME_BACK: 'Welcome back',
    SIGN_IN_SUB: 'Sign in to open Microspot',
    USERNAME: 'Username',
    PASSWORD: 'Password',
    SIGN_IN: 'Sign In',
    WRONG_CREDENTIALS: 'Incorrect username or password',
  },
} as const;

export const ar = {
  AUTH: {
    // Boot column
    SYSTEM_SERVICES: 'خدمات النظام',
    INITIALIZING: 'جارٍ التهيئة…',
    POWERING_ON: 'جارٍ التشغيل…',
    POWERING_ON_X: 'جارٍ تشغيل {{s}}…',
    ALL_READY: 'كل الأنظمة جاهزة',
    ALL_ONLINE: 'كل الأنظمة تعمل',
    ENGINE_OFFLINE_LOCAL: 'المحرّك غير متصل — وضع محلي',
    ATTENTION: 'بحاجة إلى انتباه',
    // Tiles
    TILE_CORE: 'الخدمات الأساسية',
    TILE_DB: 'قاعدة البيانات والتخزين',
    TILE_MAPS: 'الخرائط وتحديد المواقع',
    TILE_VIDEO: 'الفيديو والتسجيل',
    TILE_AI: 'الذكاء الاصطناعي والتحليلات',
    TILE_IDENT: 'الهوية والتتبّع',
    // Tile end-slot states
    NOT_RUNNING: 'غير مشغّل',
    FAILED: 'فشل',
    READY: 'جاهز',
    // Tile readouts (live numbers)
    N_CAMERAS: '{{n}} كاميرا',
    RECORDS_MB: '{{n}} سجلاً · {{m}} م.ب',
    N_POSITIONS: '{{n}} موضع كاميرا',
    STREAMS_CLIPS: '{{n}} بثاً · {{m}} مقطعاً',
    MODELS_READY: '{{n}} من {{m}} نماذج جاهزة',
    LOADING_MODELS: 'جارٍ تحميل النماذج…',
    PEOPLE_TRACKED: '{{n}} شخصاً متتبَّعاً',
    // Sign-in card
    WELCOME_BACK: 'أهلاً بعودتك',
    SIGN_IN_SUB: 'سجّل الدخول لفتح مايكروسبوت',
    USERNAME: 'اسم المستخدم',
    PASSWORD: 'كلمة المرور',
    SIGN_IN: 'تسجيل الدخول',
    WRONG_CREDENTIALS: 'اسم المستخدم أو كلمة المرور غير صحيحة',
  },
} as const;
