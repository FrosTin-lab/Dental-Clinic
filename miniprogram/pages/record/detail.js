const visitService = require('../../services/visits');
const { getBaseUrl } = require('../../config/index');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, weekdayLabel, money, statusMeta, calcAge,
} = require('../../utils/format');

const GENDER_LABELS = { male: '男', female: '女', unknown: '未知' };

Page({
  data: {
    loading: true,
    id: 0,
    role: '',
    isPatient: false,
    isDoctor: false,
    canOpenWorkspace: false,
    visit: null,
    toothExams: [],
    items: [],
    itemsTotalText: '0.00',
    plan: null,
    photos: [],
    billId: 0,
    billStatusText: '本次就诊未生成收费单',
    planMissingText: '本次就诊未关联治疗方案',
  },

  onLoad(options) {
    this.id = Number(options.id || 0);
  },

  onShow() {
    if (!requireLogin()) return;
    const user = getUser();
    this.setData({
      id: this.id,
      role: user.role,
      isPatient: user.role === 'patient',
      isDoctor: user.role === 'doctor',
    });
    if (!this.id) {
      this.setData({ loading: false });
      wx.showToast({ title: '缺少病历信息', icon: 'none' });
      return;
    }
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const result = await visitService.detail(this.id);
      const raw = result.visit || {};
      const base = getBaseUrl();
      const photos = (Array.isArray(raw.photos) ? raw.photos : []).map((photo) => (
        /^https?:\/\//.test(photo) ? photo : `${base}${photo}`
      ));
      const items = (result.items || []).map((item) => ({
        id: item.id,
        name: item.name,
        toothText: item.toothCode ? `牙位 ${item.toothCode}` : '未指定牙位',
        quantity: item.quantity,
        unitPriceText: money(item.unitPriceCents),
        amountText: money(item.amountCents),
      }));
      const total = (result.items || []).reduce((sum, item) => sum + Number(item.amountCents || 0), 0);
      const age = calcAge(raw.patientBirth);
      const visit = {
        id: raw.id,
        dateText: dateLabel(raw.date),
        weekdayText: weekdayLabel(raw.date),
        status: raw.status === 'draft' ? 'draft' : 'completed',
        patientName: raw.patientName || '',
        genderText: GENDER_LABELS[raw.patientGender] || '',
        ageText: age === '' ? '' : `${age}岁`,
        allergyText: raw.patientAllergy && raw.patientAllergy !== '无' ? raw.patientAllergy : '无特殊过敏',
        doctorName: raw.doctorName || '',
        storeName: raw.storeName || '',
        chiefComplaintText: raw.chiefComplaint || '未填写',
        examResultText: raw.examResult || '本次就诊未填写检查结果',
        diagnosisText: raw.diagnosis || '医生尚未完善诊断',
        adviceText: raw.advice || '未填写医嘱',
        planStepText: raw.planStep ? `第 ${raw.planStep} 次治疗` : '',
        photosCount: photos.length,
      };
      const plan = result.plan ? {
        id: result.plan.id,
        no: result.plan.no,
        title: result.plan.title,
        statusLabel: statusMeta('plan', result.plan.status).label,
        totalText: money(result.plan.total_cents || 0),
        paidText: money(result.plan.paid_cents || 0),
      } : null;
      const billStatusText = raw.billStatus
        ? `收费单 ${statusMeta('bill', raw.billStatus).label}`
        : '本次就诊未生成收费单';
      this.setData({
        loading: false,
        visit,
        toothExams: result.toothExams || [],
        items,
        itemsTotalText: money(total),
        plan,
        photos,
        billId: raw.billId || 0,
        billStatusText,
        canOpenWorkspace: this.data.isDoctor && raw.status === 'draft',
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  previewPhoto(event) {
    const index = Number(event.currentTarget.dataset.index);
    const urls = this.data.photos;
    if (!urls.length) return;
    wx.previewImage({ current: urls[index], urls });
  },

  openPlan() {
    if (!this.data.plan) return;
    wx.navigateTo({ url: `/pages/plan/detail?id=${this.data.plan.id}` });
  },

  openBill() {
    if (!this.data.billId) return;
    wx.navigateTo({ url: `/pages/bill/detail?id=${this.data.billId}` });
  },

  openWorkspace() {
    const visit = this.data.visit;
    if (!visit) return;
    wx.navigateTo({ url: `/pages/doc/visit?id=${visit.id}` });
  },
});
