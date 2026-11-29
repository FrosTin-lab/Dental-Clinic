const QUADRANTS = [
  { key: 'upperRight', label: '右上颌', teeth: ['18', '17', '16', '15', '14', '13', '12', '11'] },
  { key: 'upperLeft', label: '左上颌', teeth: ['21', '22', '23', '24', '25', '26', '27', '28'] },
  { key: 'lowerLeft', label: '左下颌', teeth: ['31', '32', '33', '34', '35', '36', '37', '38'] },
  { key: 'lowerRight', label: '右下颌', teeth: ['48', '47', '46', '45', '44', '43', '42', '41'] },
];

function normalize(value) {
  const map = {};
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item && item.toothCode) map[item.toothCode] = item.result || '';
    }
  } else if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      const item = value[key];
      map[key] = typeof item === 'string' ? item : (item && item.result) || '';
    }
  }
  return map;
}

function toneOf(result) {
  if (!result) return '';
  if (result.includes('缺') || result.includes('无牙')) return 'tooth-missing';
  if (result.includes('龋') || result.includes('炎')) return 'tooth-danger';
  if (result.includes('修') || result.includes('充填') || result.includes('冠')) return 'tooth-info';
  if (result.includes('待') || result.includes('观察')) return 'tooth-warn';
  return 'tooth-filled';
}

Component({
  options: { styleIsolation: 'apply-shared' },
  properties: {
    value: { type: null, value: [] },
    editable: { type: Boolean, value: true },
  },
  data: { quadrants: [], legend: [] },
  observers: {
    value(value) {
      const map = normalize(value);
      const quadrants = QUADRANTS.map((quadrant) => ({
        ...quadrant,
        items: quadrant.teeth.map((tooth) => ({ tooth, tone: toneOf(map[tooth]) })),
      }));
      this.setData({
        quadrants,
        legend: Object.keys(map).filter((key) => map[key]).map((key) => ({ tooth: key, result: map[key] })),
      });
    },
  },
  methods: {
    onTap(event) {
      if (!this.data.editable) return;
      this.triggerEvent('toothtap', { toothCode: event.currentTarget.dataset.tooth });
    },
  },
});
