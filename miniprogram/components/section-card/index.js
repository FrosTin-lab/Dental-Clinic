Component({
  options: { styleIsolation: 'apply-shared', multipleSlots: true },
  properties: {
    title: { type: String, value: '' },
    extra: { type: String, value: '' },
    showHead: { type: Boolean, value: true },
  },
  methods: {
    onExtra() {
      this.triggerEvent('extra');
    },
  },
});
