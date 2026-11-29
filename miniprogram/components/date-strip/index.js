const { dateLabel, weekdayLabel } = require('../../utils/format');

Component({
  options: { styleIsolation: 'apply-shared' },
  properties: {
    dates: { type: Array, value: [] },
    value: { type: String, value: '' },
  },
  data: { items: [] },
  observers: {
    'dates, value': function observe(dates, value) {
      const items = (dates || []).map((item) => {
        const date = typeof item === 'string' ? item : item.date;
        return {
          date,
          label: typeof item === 'string' ? dateLabel(date, false) : (item.label || dateLabel(date, false)),
          weekday: typeof item === 'string' ? weekdayLabel(date) : (item.weekday || weekdayLabel(date)),
          count: typeof item === 'string' ? 0 : Number(item.count || 0),
          disabled: typeof item === 'string' ? false : Boolean(item.disabled),
        };
      });
      this.setData({ items });
    },
  },
  methods: {
    onTap(event) {
      const { date, disabled } = event.currentTarget.dataset;
      if (disabled) return;
      this.triggerEvent('change', { date });
    },
  },
});
