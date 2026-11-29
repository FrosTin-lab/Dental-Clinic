const { getBaseUrl } = require('../../config/index');
const uploadService = require('../../services/upload');

Component({
  options: { styleIsolation: 'apply-shared' },
  properties: {
    photos: { type: Array, value: [] },
    max: { type: Number, value: 6 },
    disabled: { type: Boolean, value: false },
  },
  data: { uploading: false, urls: [] },
  observers: {
    photos(photos) {
      const base = getBaseUrl();
      this.setData({
        urls: (photos || []).map((photo) => (photo && photo.startsWith('http') ? photo : `${base}${photo}`)),
      });
    },
  },
  methods: {
    choose() {
      if (this.data.disabled) return;
      const remaining = Math.max(0, this.data.max - (this.data.photos || []).length);
      if (!remaining) {
        wx.showToast({ title: `最多上传 ${this.data.max} 张`, icon: 'none' });
        return;
      }
      wx.chooseMedia({
        count: remaining,
        mediaType: ['image'],
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: (res) => {
          const files = (res.tempFiles || []).map((file) => file.tempFilePath).filter(Boolean);
          if (files.length) this.uploadAll(files);
        },
      });
    },
    async uploadAll(files) {
      this.setData({ uploading: true });
      wx.showLoading({ title: '上传中', mask: true });
      const added = [];
      try {
        for (const file of files) {
          const result = await uploadService.upload(file);
          if (result && result.url) added.push(result.url);
        }
        const photos = [...(this.data.photos || []), ...added];
        this.triggerEvent('change', { photos });
      } catch (error) {
        if (added.length) this.triggerEvent('change', { photos: [...(this.data.photos || []), ...added] });
      } finally {
        wx.hideLoading();
        this.setData({ uploading: false });
      }
    },
    preview(event) {
      const { index } = event.currentTarget.dataset;
      wx.previewImage({ current: this.data.urls[index], urls: this.data.urls });
    },
    remove(event) {
      if (this.data.disabled) return;
      const { index } = event.currentTarget.dataset;
      wx.showModal({
        title: '删除照片',
        content: '确定删除这张检查照片吗？',
        success: (res) => {
          if (!res.confirm) return;
          const photos = [...(this.data.photos || [])];
          photos.splice(index, 1);
          this.triggerEvent('change', { photos });
        },
      });
    },
  },
});
