// Cameras-table feature vocabulary (§14). Feature-specific copy only — shared
// verbs come from COMMON. {{n}}/{{name}} placeholders follow the AUTH readout
// pattern (translate pipe params / translateService.instant params).
export const en = {
  CAMERAS_TABLE: {
    TITLE: 'Cameras',
    N_CAMERAS: '{{n}} cameras',
    SEARCH_PLACEHOLDER: 'Search cameras, buildings, roads, areas…',
    ADD_CAMERA: 'Add camera',
    // Group-by menu (legacy cam-group-menu)
    GROUP_BY: 'Group by',
    GROUP_NONE: 'None (cameras only)',
    LEVEL_AREA: 'Area',
    LEVEL_TYPE: 'Type',
    LEVEL_BUILDING: 'Building / Road',
    LEVEL_FLOOR: 'Floor',
    // Group labels
    TYPE_BUILDINGS: 'Buildings',
    TYPE_OUTDOOR: 'Outdoor',
    GROUND_FLOOR: 'Ground (G)',
    FLOOR_N: 'Floor {{n}}',
    ROAD_N: 'Road #{{n}}',
    // Table
    COL_NAME: 'Name',
    COL_PLACE: 'Place',
    COL_STREAM: 'Stream',
    STREAM_RTSP: 'RTSP',
    STREAM_YOUTUBE: 'YouTube',
    STREAM_NONE: 'No stream',
    EMPTY: 'No cameras yet',
    NO_MATCH: 'No cameras match the filter',
    // Row actions
    EDIT_FROM_MAP: 'From the map for now',
    DELETE: 'Delete',
    CONFIRM_DELETE: 'Delete "{{name}}"? This cannot be undone.',
  },
};

export const ar = {
  CAMERAS_TABLE: {
    TITLE: 'الكاميرات',
    N_CAMERAS: '{{n}} كاميرا',
    SEARCH_PLACEHOLDER: 'ابحث باسم الكاميرا أو المبنى أو الطريق أو المنطقة…',
    ADD_CAMERA: 'إضافة كاميرا',
    // Group-by menu
    GROUP_BY: 'تجميع حسب',
    GROUP_NONE: 'بلا تجميع (الكاميرات فقط)',
    LEVEL_AREA: 'المنطقة',
    LEVEL_TYPE: 'النوع',
    LEVEL_BUILDING: 'المبنى / الطريق',
    LEVEL_FLOOR: 'الطابق',
    // Group labels
    TYPE_BUILDINGS: 'المباني',
    TYPE_OUTDOOR: 'خارجي',
    GROUND_FLOOR: 'الطابق الأرضي (G)',
    FLOOR_N: 'الطابق {{n}}',
    ROAD_N: 'طريق رقم {{n}}',
    // Table
    COL_NAME: 'الاسم',
    COL_PLACE: 'الموقع',
    COL_STREAM: 'البث',
    STREAM_RTSP: 'RTSP',
    STREAM_YOUTUBE: 'يوتيوب',
    STREAM_NONE: 'بلا بث',
    EMPTY: 'لا توجد كاميرات بعد',
    NO_MATCH: 'لا توجد كاميرات تطابق البحث',
    // Row actions
    EDIT_FROM_MAP: 'التعديل من الخريطة حالياً',
    DELETE: 'حذف',
    CONFIRM_DELETE: 'حذف «{{name}}»؟ لا يمكن التراجع عن هذا الإجراء.',
  },
};
