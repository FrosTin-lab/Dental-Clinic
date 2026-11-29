const patientsService = require('../../services/patients');
const publicService = require('../../services/public');
const { requireLogin, getUser } = require('../../utils/auth');
const { todayString } = require('../../utils/format');

const GENDERS = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
  { value: 'unknown', label: '未知' },
];

Page({
  data: {
    role: '',
    isAdmin: false,
    isEdit: false,
    patientId: 0,
    storeLocked: true,
    loading: true,
    submitting: false,
    today: '',
    genderOptions: GENDERS.map((item) => item.label),
    genderIndex: 2,
    storeNames: [],
    storeIndex: 0,
    storeName: '',
    createAccount: true,
    form: {
      name: '',
      gender: 'unknown',
      birthDate: '',
      phone: '',
      allergy: '',
      historySummary: '',
      storeId: '',
    },
  },

  onLoad(options) {
    if (!requireLogin()) return;
    const user = getUser();
    if (!['front', 'admin'].includes(user.role)) {
      wx.showToast({ title: '只有前台/管理者可以建档', icon: 'none' });
      wx.reLaunch({ url: '/pages/home/home' });
      return;
    }
    this.user = user;
    this.ready = true;
    const id = Number(options.id || 0);
    this.setData({
      role: user.role,
      isAdmin: user.role === 'admin',
      storeLocked: user.role !== 'admin',
      isEdit: id > 0,
      patientId: id,
      today: todayString(),
      createAccount: id <= 0,
    });
    if (id > 0) wx.setNavigationBarTitle({ title: '编辑患者档案' });
    this.loadInit();
  },

  async loadInit() {
    try {
      const storeResult = await publicService.stores();
      const stores = (storeResult.list || []).map((store) => ({ id: Number(store.id), name: store.name }));
      this.stores = stores;
      let form = { ...this.data.form };
      let genderIndex = 2;
      let storeId = this.data.storeLocked
        ? Number(this.user.storeId)
        : (stores[0] ? stores[0].id : 0);
      if (this.data.isEdit) {
        const result = await patientsService.detail(this.data.patientId);
        const patient = result.patient || {};
        const found = GENDERS.findIndex((item) => item.value === patient.gender);
        genderIndex = found >= 0 ? found : 2;
        form = {
          name: patient.name || '',
          gender: patient.gender || 'unknown',
          birthDate: patient.birthDate || '',
          phone: patient.phone || '',
          allergy: patient.allergy || '',
          historySummary: patient.historySummary || '',
          storeId: patient.storeId ? String(patient.storeId) : '',
        };
        storeId = Number(patient.storeId || storeId);
      } else {
        form.storeId = storeId ? String(storeId) : '';
        form.gender = GENDERS[2].value;
      }
      const storeIndex = Math.max(0, stores.findIndex((store) => store.id === Number(storeId)));
      const own = stores.find((store) => store.id === Number(storeId));
      this.setData({
        storeNames: stores.map((store) => store.name),
        storeIndex,
        storeName: own ? own.name : '',
        genderIndex,
        form,
        loading: false,
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ [`form.${field}`]: event.detail.value });
  },

  onGenderChange(event) {
    const genderIndex = Number(event.detail.value || 0);
    this.setData({ genderIndex, 'form.gender': GENDERS[genderIndex].value });
  },

  onBirthChange(event) {
    this.setData({ 'form.birthDate': event.detail.value });
  },

  onStoreChange(event) {
    const storeIndex = Number(event.detail.value || 0);
    const storeName = this.data.storeNames[storeIndex] || '';
    const storeId = (this.stores || [])[storeIndex] ? String(this.stores[storeIndex].id) : '';
    this.setData({ storeIndex, storeName, 'form.storeId': storeId });
  },

  onCreateAccountChange(event) {
    this.setData({ createAccount: Boolean(event.detail.value) });
  },

  validate() {
    const form = this.data.form;
    const name = String(form.name || '').trim();
    const phone = String(form.phone || '').trim();
    if (!name) {
      wx.showToast({ title: '请输入患者姓名', icon: 'none' });
      return null;
    }
    if (!/^1\d{10}$/.test(phone)) {
      wx.showToast({ title: '请输入正确的 11 位手机号', icon: 'none' });
      return null;
    }
    if (this.data.isAdmin && !String(form.storeId || '')) {
      wx.showToast({ title: '请选择所属门店', icon: 'none' });
      return null;
    }
    return { name, phone };
  },

  async submit() {
    if (this.data.submitting) return;
    const valid = this.validate();
    if (!valid) return;
    const form = this.data.form;
    const payload = {
      name: valid.name,
      phone: valid.phone,
      gender: form.gender || 'unknown',
      birthDate: form.birthDate || '',
      allergy: String(form.allergy || '').trim(),
      historySummary: String(form.historySummary || '').trim(),
    };
    if (this.data.isAdmin) payload.storeId = Number(form.storeId);
    else payload.storeId = Number(this.user.storeId);
    if (!this.data.isEdit) {
      payload.createAccount = Boolean(this.data.createAccount);
      if (payload.createAccount) payload.password = valid.phone.slice(-6);
    }
    this.setData({ submitting: true });
    try {
      if (this.data.isEdit) {
        await patientsService.update(this.data.patientId, payload);
        wx.showToast({ title: '档案已保存', icon: 'success' });
        setTimeout(() => this.goBack(), 500);
      } else {
        const result = await patientsService.create(payload);
        this.afterCreated(result, valid.phone);
      }
    } catch (error) {
      if (!this.data.isEdit && this.data.createAccount && error && error.status === 409) {
        wx.showModal({
          title: '账号开通失败',
          content: error.message || '该手机号已存在登录账号，可只建档不开通账号。',
          confirmText: '不开账号建档',
          cancelText: '返回修改',
          success: (res) => {
            if (!res.confirm) return;
            this.setData({ createAccount: false }, () => this.submit());
          },
        });
      }
    } finally {
      this.setData({ submitting: false });
    }
  },

  afterCreated(result, phone) {
    const account = result && result.account;
    if (account) {
      wx.showModal({
        title: '建档成功，账号已开通',
        content: `患者账号：${account.account}\n初始密码：${account.initialPassword || phone.slice(-6)}\n\n请把账号密码告知患者，并提醒首次登录后修改密码。`,
        showCancel: false,
        confirmText: '完成',
        success: () => this.goBack(),
      });
      return;
    }
    wx.showToast({ title: '建档成功', icon: 'success' });
    setTimeout(() => this.goBack(), 500);
  },

  goBack() {
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack();
      return;
    }
    wx.reLaunch({ url: '/pages/home/home' });
  },
});
