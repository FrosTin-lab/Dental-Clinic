const { statusMeta } = require('../../utils/format');

Component({
  options: { styleIsolation: 'apply-shared' },
  properties: {
    value: { type: String, value: '' },
    kind: { type: String, value: 'appointment' },
  },
  data: { label: '', tone: 'gray' },
  observers: {
    'value, kind': function observe(value, kind) {
      const meta = statusMeta(kind, value);
      this.setData({ label: meta.label, tone: meta.tone });
    },
  },
});
