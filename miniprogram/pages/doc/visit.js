const visitService = require('../../services/visits');
const publicService = require('../../services/public');
const { requireRole } = require('../../utils/auth');
const {
  calcAge, dateLabel, money, statusMeta, relativeTime,
} = require('../../utils/format');

const TOOTH_RESULTS = [
  { label: '龋坏', result: '龋坏', suggestion: '建议充填治疗' },
  { label: '深龋', result: '深龋', suggestion: '建议根管治疗或垫底充填' },
  { label: '已充填', result: '已充填', suggestion: '定期复查充填体' },
  { label: '缺失', result: '缺失', suggestion: '建议修复或种植评估' },
  { label: '待观察', result: '待观察', suggestion: '3-6 个月复查' },
  { label: '清除', result: '', suggestion: '' },
];

const TOOTH_CODES = [
  '18', '17', '16', '15', '14', '13', '12', '11',
  '21', '22', '23', '24', '25', '26', '27', '28',
  '31', '32', '33', '34', '35', '36', '37', '38',
  '48', '47', '46', '45', '44', '43', '42', '41',
];

const TOOTH_OPTIONS = ['不指定'].concat(TOOTH_CODES);

const BILL_STATUS_TEXT = { unpaid: '待收费', paid: '已收费', cancelled: '已作废', reversed: '已冲正' };

function resultTone(result) {
  if (!result) return 'gray';
  if (result.includes('缺')) return 'gray';
  if (result.includes('龋') || result.includes('炎')) return 'red';
  if (result.includes('充填') || result.includes('冠') || result.includes('修')) return 'blue';
  if (result.includes('待') || result.includes('观察')) return 'orange';
  return 'teal';
}

function buildToothExamList(exams) {
  return (exams || []).map((item) => ({
    toothCode: item.toothCode,
    result: item.result,
    suggestion: item.suggestion || '',
    tone: resultTone(item.result),
  }));
}

function decorateItem(item, index) {
  const quantity = Number(item.quantity) || 1;
  const unitPriceCents = Number(item.unitPriceCents) || 0;
  const amountCents = Number(item.amountCents) || unitPriceCents * quantity;
  return {
    key: `item-${index}-${item.serviceId || 'service'}-${item.toothCode || 'none'}`,
    id: item.id || null,
    serviceId: item.serviceId,
    name: item.name || '诊疗项目',
    toothCode: item.toothCode || '',
    quantity,
    unitPriceCents,
    amountCents,
    toothText: item.toothCode ? `牙位 ${item.toothCode}` : '未指定牙位',
    unitPriceText: money(unitPriceCents),
    amountText: money(amountCents),
  };
}

Page({
  data: {
    loading: true,
    loadError: '',
    saving: false,
    completing: false,
    readOnly: false,
    visitId: null,
    visit: {},
    patientInitial: '患',
    patientMetaText: '',
    hasAllergy: false,
    billStatusText: '',
    form: { chiefComplaint: '', examResult: '', diagnosis: '', advice: '' },
    toothExams: [],
    toothExamList: [],
    services: [],
    serviceLabels: [],
    items: [],
    totalCents: 0,
    totalText: '0.00',
    itemCount: 0,
    photos: [],
    plan: null,
    history: [],
    historyLoading: true,
    showItemModal: false,
    draftServiceIndex: 0,
    draftServiceId: null,
    draftServiceName: '',
    draftServiceMeta: '',
    draftToothIndex: 0,
    draftToothLabel: '不指定',
    draftQuantity: 1,
    draftAmountCents: 0,
    draftAmountText: '0.00',
    toothOptions: TOOTH_OPTIONS,
  },

  onLoad(options) {
    if (!requireRole('doctor')) return;
    const id = Number(options.id);
    if (!id) {
      wx.showToast({ title: '缺少就诊编号', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 500);
      return;
    }
    this.dirty = false;
    this.loaded = false;
    this.completed = false;
    this.setData({ visitId: id, historyLoading: true });
    this.load(id);
  },

  onShow() {
    requireRole('doctor');
  },

  onHide() {
    this.cacheDraft();
  },

  onUnload() {
    this.cacheDraft();
  },

  draftKey() {
    return `visit-draft-${this.data.visitId}`;
  },

  cacheDraft() {
    if (!this.loaded || !this.data.visitId || this.data.readOnly || !this.dirty) return;
    const draft = {
      form: this.data.form,
      toothExams: this.data.toothExams,
      items: this.data.items,
      photos: this.data.photos,
      savedAt: new Date().toISOString(),
    };
    try {
      wx.setStorageSync(this.draftKey(), draft);
    } catch (error) {
      // 本地缓存失败不影响就诊流程
    }
  },

  async load(id) {
    try {
      const detail = await visitService.detail(id);
      const visit = detail.visit || {};
      const toothExams = (detail.toothExams || []).map((item) => ({
        toothCode: item.toothCode,
        result: item.result,
        suggestion: item.suggestion || '',
      }));
      const items = (detail.items || []).map(decorateItem);
      const readOnly = visit.status !== 'draft';
      const age = calcAge(visit.patientBirth);
      const allergy = visit.patientAllergy || '';
      const form = {
        chiefComplaint: visit.chiefComplaint || '',
        examResult: visit.examResult || '',
        diagnosis: visit.diagnosis || '',
        advice: visit.advice || '',
      };
      const plan = this.decoratePlan(detail.plan, visit);
      const billStatusText = visit.billStatus ? (BILL_STATUS_TEXT[visit.billStatus] || '') : '';
      this.loaded = true;
      this.setData({
        loading: false,
        visit,
        patientInitial: visit.patientName ? String(visit.patientName).slice(0, 1) : '患',
        patientMetaText: age !== '' ? `${age} 岁` : '年龄未登记',
        hasAllergy: Boolean(allergy && allergy !== '无'),
        billStatusText,
        readOnly,
        form,
        toothExams,
        toothExamList: buildToothExamList(toothExams),
        photos: visit.photos || [],
        plan,
        items,
        totalCents: items.reduce((sum, item) => sum + item.amountCents, 0),
        totalText: money(items.reduce((sum, item) => sum + item.amountCents, 0)),
        itemCount: items.length,
      });
      this.dirty = false;
      this.loadServices();
      this.loadHistory(visit.patientId);
      if (readOnly) {
        try {
          wx.removeStorageSync(this.draftKey());
        } catch (error) {
          // 忽略
        }
      } else {
        this.restoreDraftIfAny();
      }
    } catch (error) {
      this.setData({ loading: false, loadError: '就诊记录加载失败，请返回列表重试' });
    }
  },

  decoratePlan(rawPlan, visit) {
    if (!rawPlan) return null;
    const meta = statusMeta('plan', rawPlan.status);
    return {
      id: rawPlan.id,
      no: rawPlan.no,
      title: rawPlan.title,
      status: rawPlan.status,
      statusLabel: meta.label,
      statusTone: meta.tone,
      totalText: money(rawPlan.total_cents || rawPlan.totalCents || 0),
      stepText: visit.planStep ? `第 ${visit.planStep} 次` : '',
    };
  },

  async loadServices() {
    try {
      const result = await publicService.services();
      const services = result.list || [];
      this.setData({
        services,
        serviceLabels: services.map((service) => (
          `${service.name} ${money(service.priceCents, true)}/${service.unit}${service.isHighRisk ? '（高风险）' : ''}`
        )),
      });
    } catch (error) {
      this.setData({ services: [], serviceLabels: [] });
    }
  },

  async loadHistory(patientId) {
    if (!patientId) {
      this.setData({ historyLoading: false });
      return;
    }
    try {
      const result = await visitService.list({ patientId, pageSize: 10 });
      const history = (result.list || [])
        .filter((item) => Number(item.id) !== Number(this.data.visitId))
        .map((item) => ({
          id: item.id,
          dateText: dateLabel(item.date),
          diagnosisText: item.diagnosis || '未填写诊断',
          statusLabel: statusMeta('visit', item.status).label,
        }));
      this.setData({ history, historyLoading: false });
    } catch (error) {
      this.setData({ history: [], historyLoading: false });
    }
  },

  restoreDraftIfAny() {
    let draft = null;
    try {
      draft = wx.getStorageSync(this.draftKey());
    } catch (error) {
      draft = null;
    }
    if (!draft || !draft.savedAt) return;
    wx.showModal({
      title: '发现未保存草稿',
      content: `上次编辑于 ${relativeTime(draft.savedAt)}，是否恢复未保存的内容？`,
      confirmText: '恢复',
      cancelText: '不恢复',
      success: (res) => {
        if (res.confirm) {
          this.applyDraft(draft);
        } else {
          try {
            wx.removeStorageSync(this.draftKey());
          } catch (error) {
            // 忽略
          }
        }
      },
    });
  },

  applyDraft(draft) {
    const form = draft.form || this.data.form;
    const toothExams = (draft.toothExams || []).map((item) => ({
      toothCode: item.toothCode,
      result: item.result || '',
      suggestion: item.suggestion || '',
    }));
    const items = (draft.items || []).map(decorateItem);
    const totalCents = items.reduce((sum, item) => sum + item.amountCents, 0);
    this.dirty = true;
    this.setData({
      form,
      toothExams,
      toothExamList: buildToothExamList(toothExams),
      items,
      totalCents,
      totalText: money(totalCents),
      itemCount: items.length,
      photos: draft.photos || this.data.photos,
    });
    wx.showToast({ title: '已恢复草稿', icon: 'none' });
  },

  onFormInput(event) {
    if (this.data.readOnly) return;
    const field = event.currentTarget.dataset.field;
    if (!field) return;
    this.dirty = true;
    this.setData({ [`form.${field}`]: event.detail.value });
  },

  onPhotosChange(event) {
    if (this.data.readOnly) return;
    this.dirty = true;
    this.setData({ photos: event.detail.photos || [] });
  },

  onToothTap(event) {
    if (this.data.readOnly) return;
    const toothCode = (event.detail && event.detail.toothCode) || event.currentTarget.dataset.tooth;
    if (!toothCode) return;
    wx.showActionSheet({
      itemList: TOOTH_RESULTS.map((item) => item.label),
      success: (res) => {
        const option = TOOTH_RESULTS[res.tapIndex];
        if (!option) return;
        const toothExams = this.data.toothExams.filter((item) => item.toothCode !== toothCode);
        if (option.result) {
          toothExams.push({ toothCode, result: option.result, suggestion: option.suggestion });
        }
        toothExams.sort((a, b) => a.toothCode.localeCompare(b.toothCode));
        this.dirty = true;
        this.setData({ toothExams, toothExamList: buildToothExamList(toothExams) });
      },
    });
  },

  openItemModal() {
    if (this.data.readOnly) return;
    if (!this.data.services.length) {
      wx.showToast({ title: '诊疗项目加载失败，请稍后重试', icon: 'none' });
      return;
    }
    const service = this.data.services[0];
    this.setData({
      showItemModal: true,
      draftServiceIndex: 0,
      draftServiceId: service.id,
      draftServiceName: service.name,
      draftServiceMeta: `${money(service.priceCents, true)}/${service.unit}${service.isHighRisk ? ' · 高风险项目' : ''}`,
      draftToothIndex: 0,
      draftToothLabel: '不指定',
      draftQuantity: 1,
      draftAmountCents: service.priceCents,
      draftAmountText: money(service.priceCents),
    });
  },

  closeItemModal() {
    this.setData({ showItemModal: false });
  },

  noop() {},

  onServicePick(event) {
    const index = Number(event.detail.value);
    const service = this.data.services[index];
    if (!service) return;
    const quantity = Number(this.data.draftQuantity) || 1;
    this.setData({
      draftServiceIndex: index,
      draftServiceId: service.id,
      draftServiceName: service.name,
      draftServiceMeta: `${money(service.priceCents, true)}/${service.unit}${service.isHighRisk ? ' · 高风险项目' : ''}`,
      draftAmountCents: service.priceCents * quantity,
      draftAmountText: money(service.priceCents * quantity),
    });
  },

  onToothPick(event) {
    const index = Number(event.detail.value);
    this.setData({
      draftToothIndex: index,
      draftToothLabel: TOOTH_OPTIONS[index] || '不指定',
    });
  },

  onDraftQty(event) {
    const delta = Number(event.currentTarget.dataset.delta) || 0;
    const quantity = Math.max(1, Math.min(99, (Number(this.data.draftQuantity) || 1) + delta));
    const service = this.data.services[this.data.draftServiceIndex];
    const unitPrice = service ? Number(service.priceCents) || 0 : 0;
    this.setData({
      draftQuantity: quantity,
      draftAmountCents: unitPrice * quantity,
      draftAmountText: money(unitPrice * quantity),
    });
  },

  addItem() {
    const service = this.data.services[this.data.draftServiceIndex];
    if (!service) {
      wx.showToast({ title: '请选择诊疗项目', icon: 'none' });
      return;
    }
    const toothCode = this.data.draftToothIndex === 0 ? '' : TOOTH_OPTIONS[this.data.draftToothIndex];
    const quantity = Math.max(1, Number(this.data.draftQuantity) || 1);
    const items = this.data.items.map((item) => ({ ...item }));
    const existIndex = items.findIndex((item) => item.serviceId === service.id && (item.toothCode || '') === toothCode);
    let merged = false;
    if (existIndex >= 0) {
      const current = items[existIndex];
      const nextQuantity = current.quantity + quantity;
      items[existIndex] = {
        ...current,
        quantity: nextQuantity,
        amountCents: current.unitPriceCents * nextQuantity,
      };
      merged = true;
    } else {
      items.push({
        serviceId: service.id,
        name: service.name,
        toothCode,
        quantity,
        unitPriceCents: service.priceCents,
        amountCents: service.priceCents * quantity,
      });
    }
    this.dirty = true;
    this.applyItems(items);
    this.setData({ showItemModal: false });
    wx.showToast({ title: merged ? '已合并同牙位项目数量' : '已添加治疗项目', icon: 'none' });
  },

  removeItem(event) {
    if (this.data.readOnly) return;
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.items[index];
    if (!item) return;
    wx.showModal({
      title: '删除项目',
      content: `确定删除「${item.name}」吗？`,
      success: (res) => {
        if (!res.confirm) return;
        const items = this.data.items.filter((entry, entryIndex) => entryIndex !== index);
        this.dirty = true;
        this.applyItems(items);
      },
    });
  },

  applyItems(list) {
    const items = (list || []).map(decorateItem);
    const totalCents = items.reduce((sum, item) => sum + Number(item.amountCents || 0), 0);
    this.setData({
      items,
      totalCents,
      totalText: money(totalCents),
      itemCount: items.length,
    });
  },

  buildPayload() {
    return {
      chiefComplaint: this.data.form.chiefComplaint,
      examResult: this.data.form.examResult,
      diagnosis: this.data.form.diagnosis,
      advice: this.data.form.advice,
      toothExams: this.data.toothExams.map((item) => ({
        toothCode: item.toothCode,
        result: item.result,
        suggestion: item.suggestion,
      })),
      items: this.data.items.map((item) => ({
        serviceId: item.serviceId,
        toothCode: item.toothCode,
        quantity: item.quantity,
      })),
      photos: this.data.photos,
    };
  },

  async persist() {
    const result = await visitService.save(this.data.visitId, this.buildPayload());
    if (result) {
      if (Array.isArray(result.items)) this.applyItems(result.items);
      if (Array.isArray(result.toothExams)) {
        const toothExams = result.toothExams.map((item) => ({
          toothCode: item.toothCode,
          result: item.result || '',
          suggestion: item.suggestion || '',
        }));
        this.setData({ toothExams, toothExamList: buildToothExamList(toothExams) });
      }
      if (result.visit) {
        this.setData({ visit: result.visit, photos: result.visit.photos || [] });
      }
    }
    this.dirty = false;
    try {
      wx.removeStorageSync(this.draftKey());
    } catch (error) {
      // 忽略
    }
    return result;
  },

  async saveDraft() {
    if (this.data.readOnly || this.data.saving || this.data.completing) return;
    this.setData({ saving: true });
    try {
      await this.persist();
      wx.showToast({ title: '已暂存', icon: 'success' });
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ saving: false });
    }
  },

  completeVisit() {
    if (this.data.readOnly || this.data.completing || this.data.saving) return;
    if (!String(this.data.form.diagnosis || '').trim()) {
      wx.showToast({ title: '请先填写诊断再完成就诊', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '完成就诊',
      content: `本次诊疗项目合计 ¥${this.data.totalText}，完成就诊后将生成待收费单，由前台结算。确认完成吗？`,
      confirmText: '确认完成',
      success: (res) => {
        if (res.confirm) this.doComplete();
      },
    });
  },

  async doComplete() {
    this.setData({ completing: true });
    try {
      await this.persist();
      const result = await visitService.complete(this.data.visitId);
      this.completed = true;
      this.dirty = false;
      try {
        wx.removeStorageSync(this.draftKey());
      } catch (error) {
        // 忽略
      }
      const billId = result.billId;
      const totalText = money(result.totalCents || 0);
      this.setData({
        completing: false,
        readOnly: true,
        visit: { ...this.data.visit, status: 'completed', billId, billStatus: billId ? 'unpaid' : '' },
        billStatusText: billId ? '待收费' : '',
      });
      if (billId) {
        wx.showModal({
          title: '就诊完成',
          content: `已生成待收费单，金额 ¥${totalText}，可前往收费单列表查看。`,
          confirmText: '查看收费单',
          cancelText: '返回',
          success: (res) => {
            if (res.confirm) {
              wx.navigateTo({ url: '/pages/bill/list' });
            } else {
              this.goBack();
            }
          },
        });
      } else {
        wx.showModal({
          title: '就诊完成',
          content: '本次就诊已完成，没有产生收费项目。',
          showCancel: false,
          success: () => this.goBack(),
        });
      }
    } catch (error) {
      this.setData({ completing: false });
    }
  },

  openPlan() {
    if (this.data.plan) {
      wx.navigateTo({ url: `/pages/plan/detail?id=${this.data.plan.id}` });
      return;
    }
    if (this.data.readOnly) return;
    wx.navigateTo({ url: `/pages/doc/plan-form?patientId=${this.data.visit.patientId}` });
  },

  openHistory(event) {
    const { id } = event.currentTarget.dataset;
    if (!id) return;
    wx.navigateTo({ url: `/pages/doc/visit?id=${id}` });
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/home/home' }),
    });
  },
});
