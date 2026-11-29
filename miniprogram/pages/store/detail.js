const publicService = require('../../services/public');
const { requireLogin, getUser } = require('../../utils/auth');

Page({
  data: {
    loading: true,
    store: {},
    doctors: [],
    doctorCount: 0,
    chairCount: 0,
    role: '',
    canBook: false,
    bookLabel: '立即预约',
  },

  onLoad(options) {
    this.storeId = Number(options.id || 0);
  },

  onShow() {
    if (!requireLogin()) return;
    const user = getUser();
    const role = user.role;
    this.setData({
      role,
      canBook: role === 'patient' || role === 'front' || role === 'admin',
      bookLabel: role === 'patient' ? '立即预约' : '代客预约',
    });
    if (!this.storeId) {
      this.setData({ loading: false });
      wx.showToast({ title: '缺少门店信息', icon: 'none' });
      return;
    }
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const result = await publicService.store(this.storeId);
      const store = result.store || {};
      const doctors = (result.doctors || []).map((doctor) => ({
        id: doctor.id,
        name: doctor.name,
        title: doctor.title || '牙医',
        initial: String(doctor.name || '医').slice(0, 1),
        intro: doctor.intro || '',
      }));
      this.setData({
        loading: false,
        store: {
          id: store.id,
          name: store.name || '门店详情',
          addressText: store.address || '暂未填写门店地址',
          phoneText: store.phone || '暂未填写联系电话',
          hoursText: store.hours || '08:30-18:00',
          introText: store.intro || '专注口腔诊疗，为每一位患者提供规范、舒适的就诊体验。',
        },
        doctors,
        doctorCount: doctors.length,
        chairCount: Number(result.chairCount || 0),
      });
      if (store.name) wx.setNavigationBarTitle({ title: store.name });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  callStore() {
    const store = this.data.store;
    if (!store || !store.phoneText || store.phoneText === '暂未填写联系电话') return;
    wx.makePhoneCall({ phoneNumber: store.phoneText, fail() {} });
  },

  copyAddress() {
    const store = this.data.store;
    if (!store) return;
    wx.setClipboardData({ data: store.addressText });
    wx.showToast({ title: '地址已复制', icon: 'none' });
  },

  openDoctor(event) {
    const { id } = event.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/doctor/detail?id=${id}` });
  },

  book() {
    const query = `storeId=${this.storeId}`;
    if (this.data.role === 'patient') {
      wx.navigateTo({ url: `/pages/booking/create?${query}` });
      return;
    }
    wx.navigateTo({ url: `/pages/booking/create?mode=front&${query}` });
  },
});
