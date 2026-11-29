Component({
  options: { styleIsolation: 'apply-shared' },
  properties: {
    label: { type: String, value: '' },
    value: { type: [String, Number], value: '' },
    unit: { type: String, value: '' },
    tone: { type: String, value: '' },
    hint: { type: String, value: '' },
  },
  methods: {
    onTap() {
      this.triggerEvent('tap');
    },
  },
});
