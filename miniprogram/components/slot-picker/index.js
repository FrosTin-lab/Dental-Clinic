const SLOT_LABELS = { available: '可约', booked: '已约', past: '已过' };

Component({
  options: { styleIsolation: 'apply-shared' },
  properties: {
    slots: { type: Array, value: [] },
    value: { type: String, value: '' },
  },
  data: { groups: [] },
  observers: {
    slots(slots) {
      const groups = [
        { period: 'AM', label: '上午', items: [] },
        { period: 'PM', label: '下午', items: [] },
      ];
      for (const slot of slots || []) {
        const group = groups.find((item) => item.period === (slot.period || (slot.startTime < '12:00' ? 'AM' : 'PM')));
        if (!group) continue;
        group.items.push({ ...slot, label: SLOT_LABELS[slot.status] || slot.status });
      }
      this.setData({ groups: groups.filter((group) => group.items.length) });
    },
  },
  methods: {
    onSelect(event) {
      const { start, status } = event.currentTarget.dataset;
      if (status !== 'available') return;
      this.triggerEvent('select', { startTime: start });
    },
  },
});
