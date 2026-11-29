const planService = require('../../services/plans');
const publicService = require('../../services/public');
const patientService = require('../../services/patients');
const { requireRole } = require('../../utils/auth');
const { calcAge, money, statusMeta } = require('../../utils/format');

const TOOTH_CODES = [
  '18', '17', '16', '15', '14', '13', '12', '11',
  '21', '22', '23', '24', '25', '26', '27', '28',
  '31', '32', '33', '34', '35', '36', '37', '38',
  '48', '47', '46', '45', '44', '43', '42', '41',
];
const TOOTH_OPTIONS = ['不指定'].concat(TOOTH_CODES);
const STEP_COUNT = 10;
const STEP_LABELS = Array.from({ length: STEP_COUNT }, (_, index) => `第${index + 1}次`);
const GENDER_LABELS = { male: '男', female: '女', unknown: '性别未登记' };
const PLAN_STATUS_LABELS = {
  draft: '待确认',
  agreed: '已同意',
  active: '执行中',
  completed: '已完成',
  rejected: '已拒绝',
  terminated: '已终止',
};

function toothIndexOf(toothCode) {
  const index = TOOTH_OPTIONS.indexOf(toothCode);
  return index >= 0 ? index : 0;
}

Page({
  data: {
    loading: true,
    loadError: '',
    readOnly: false,
    saving: false,
    submitting: false,
    saved: false,
    planId: null,
    patientId: null,
    patient: {},
    patientInitial: '患',
    patientName: '',
    patientMetaText: '',
    hasAllergy: false,
    patientAllergy: '',
    title: '',
    services: [],
    serviceLabels: [],
    toothOptions: TOOTH_OPTIONS,
    stepOptions: STEP_LABELS,
    rows: [],
    totalCents: 0,
    totalText: '0.00',
    stepCount: 0,
    highRiskCount: 0,
    highRiskText: '',
    statusNotice: '',
    statusLabel: '',
    planNo: '',
  },

  onLoad(options) {
    if (!requireRole('doctor')) return;
    const patientId = Number(options.patientId);
    const planId = Number(options.id);
    if (!patientId && !planId) {
      wx.showToast({ title: '缺少患者信息', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 500);
      return;
    }
    this.rowSeq = 0;
    this.setData({ planId: planId || null, patientId: patientId || null });
    wx.setNavigationBarTitle({ title: planId ? '编辑治疗方案' : '创建治疗方案' });
    this.load(patientId, planId);
  },

  onShow() {
    requireRole('doctor');
  },

  async load(patientId, planId) {
    try {
      const serviceResult = await publicService.services();
      const services = serviceResult.list || [];
      this.setData({
        services,
        serviceLabels: services.map((service) => (
          `${service.name} ${money(service.priceCents, true)}/${service.unit}${service.isHighRisk ? '（高风险）' : ''}`
        )),
      });
      let planResult = null;
      if (planId) planResult = await planService.detail(planId);
      const plan = planResult ? planResult.plan : null;
      const readOnly = Boolean(plan && plan.status !== 'draft');
      let rows = [];
      let title = '';
      let resolvedPatientId = patientId;
      if (plan) {
        resolvedPatientId = plan.patientId || patientId;
        title = plan.title || '';
        rows = (planResult.items || []).map((item, index) => {
          const serviceIndex = services.findIndex((service) => service.id === item.serviceId);
          const step = Math.max(1, Math.min(STEP_COUNT, Number(item.step) || 1));
          return {
            key: `plan-${index}-${item.id || item.serviceId}`,
            serviceId: item.serviceId,
            serviceIndex,
            serviceName: item.name || (serviceIndex >= 0 ? services[serviceIndex].name : ''),
            isHighRisk: Boolean(item.isHighRisk),
            toothCode: item.toothCode || '',
            toothIndex: toothIndexOf(item.toothCode),
            toothLabel: item.toothCode || '不指定',
            step,
            stepIndex: step - 1,
            stepLabel: STEP_LABELS[step - 1] || `第${step}次`,
            quantity: Number(item.quantity) || 1,
            intervalDays: Number(item.intervalDays) || 0,
            unitPriceCents: Number(item.unitPriceCents) || 0,
            unitPriceText: money(item.unitPriceCents || 0),
            amountCents: Number(item.amountCents) || 0,
            amountText: money(item.amountCents || 0),
          };
        });
      } else {
        rows = [this.createRow()];
      }
      const meta = plan ? statusMeta('plan', plan.status) : { label: '', tone: 'gray' };
      this.setData({
        loading: false,
        patientId: resolvedPatientId,
        title,
        rows: [],
        plan,
        planId: plan ? plan.id : planId,
        readOnly,
        planNo: plan ? plan.no : '',
        statusLabel: plan ? (PLAN_STATUS_LABELS[plan.status] || meta.label) : '',
        statusNotice: readOnly ? '该方案已提交或已确认，不能再编辑项目与金额。' : '',
      });
      this.recalcRows(rows);
      this.loadPatient(resolvedPatientId, plan);
    } catch (error) {
      this.setData({ loading: false, loadError: '方案加载失败，请返回重试' });
    }
  },

  async loadPatient(patientId, plan) {
    let patient = null;
    try {
      const result = await patientService.detail(patientId);
      patient = result.patient;
    } catch (error) {
      patient = null;
    }
    if (!patient) {
      patient = {
        id: patientId,
        name: (plan && plan.patientName) || `患者 #${patientId}`,
        allergy: '',
        birthDate: '',
        gender: 'unknown',
        phone: '',
      };
    }
    const age = calcAge(patient.birthDate);
    const metaParts = [];
    if (patient.gender && patient.gender !== 'unknown') metaParts.push(GENDER_LABELS[patient.gender] || '');
    if (age !== '') metaParts.push(`${age} 岁`);
    if (patient.phone) metaParts.push(patient.phone);
    const allergy = patient.allergy || '';
    this.setData({
      patient,
      patientInitial: patient.name ? String(patient.name).slice(0, 1) : '患',
      patientName: patient.name || `患者 #${patientId}`,
      patientMetaText: metaParts.length ? metaParts.join(' · ') : '基础信息未登记',
      patientAllergy: allergy,
      hasAllergy: Boolean(allergy && allergy !== '无'),
    });
  },

  createRow() {
    this.rowSeq = (this.rowSeq || 0) + 1;
    return {
      key: `row-${this.rowSeq}-${Date.now()}`,
      serviceId: null,
      serviceIndex: -1,
      serviceName: '',
      isHighRisk: false,
      toothCode: '',
      toothIndex: 0,
      toothLabel: '不指定',
      step: 1,
      stepIndex: 0,
      stepLabel: STEP_LABELS[0],
      quantity: 1,
      intervalDays: 0,
      unitPriceCents: 0,
      unitPriceText: money(0),
      amountCents: 0,
      amountText: money(0),
    };
  },

  recalcRows(rows) {
    const services = this.data.services || [];
    const decorated = (rows || []).map((row, index) => {
      const quantity = Math.max(1, Number(row.quantity) || 1);
      const step = Math.max(1, Math.min(STEP_COUNT, Number(row.step) || 1));
      const unitPriceCents = Number(row.unitPriceCents) || 0;
      const serviceIndex = services.findIndex((service) => service.id === row.serviceId);
      const service = serviceIndex >= 0 ? services[serviceIndex] : null;
      const toothIndex = row.toothCode ? toothIndexOf(row.toothCode) : 0;
      const intervalDays = row.intervalDays === '' || row.intervalDays === undefined ? row.intervalDays : Number(row.intervalDays);
      return {
        ...row,
        key: row.key || `row-${index}-${row.serviceId || 'new'}`,
        serviceIndex: serviceIndex,
        serviceName: row.serviceName || (service ? service.name : ''),
        isHighRisk: service ? Boolean(service.isHighRisk) : Boolean(row.isHighRisk),
        toothIndex,
        toothLabel: row.toothCode || '不指定',
        step,
        stepIndex: step - 1,
        stepLabel: STEP_LABELS[step - 1] || `第${step}次`,
        quantity,
        intervalDays,
        unitPriceCents,
        unitPriceText: money(unitPriceCents),
        amountCents: unitPriceCents * quantity,
        amountText: money(unitPriceCents * quantity),
      };
    });
    const totalCents = decorated.reduce((sum, row) => sum + row.amountCents, 0);
    const stepSet = new Set(decorated.filter((row) => row.serviceId).map((row) => row.step));
    const highRiskCount = decorated.filter((row) => row.serviceId && row.isHighRisk).length;
    this.setData({
      rows: decorated,
      totalCents,
      totalText: money(totalCents),
      stepCount: stepSet.size,
      highRiskCount,
      highRiskText: highRiskCount
        ? `本方案含 ${highRiskCount} 个高风险项目，提交后患者需阅读并勾选知情同意后才能确认。`
        : '',
    });
  },

  onTitleInput(event) {
    this.setData({ title: event.detail.value, saved: false });
  },

  onServiceChange(event) {
    if (this.data.readOnly) return;
    const index = Number(event.currentTarget.dataset.index);
    const value = Number(event.detail.value);
    const service = this.data.services[value];
    if (!service) return;
    const rows = this.data.rows.map((row, rowIndex) => (
      rowIndex === index
        ? {
          ...row,
          serviceId: service.id,
          serviceIndex: value,
          serviceName: service.name,
          unitPriceCents: service.priceCents,
          isHighRisk: Boolean(service.isHighRisk),
        }
        : row
    ));
    this.setData({ saved: false });
    this.recalcRows(rows);
  },

  onToothChange(event) {
    if (this.data.readOnly) return;
    const index = Number(event.currentTarget.dataset.index);
    const value = Number(event.detail.value);
    const toothCode = value === 0 ? '' : TOOTH_OPTIONS[value];
    const rows = this.data.rows.map((row, rowIndex) => (
      rowIndex === index ? { ...row, toothCode, toothIndex: value } : row
    ));
    this.setData({ saved: false });
    this.recalcRows(rows);
  },

  onStepChange(event) {
    if (this.data.readOnly) return;
    const index = Number(event.currentTarget.dataset.index);
    const value = Number(event.detail.value);
    const rows = this.data.rows.map((row, rowIndex) => (
      rowIndex === index ? { ...row, step: value + 1, stepIndex: value } : row
    ));
    this.setData({ saved: false });
    this.recalcRows(rows);
  },

  onQtyChange(event) {
    if (this.data.readOnly) return;
    const index = Number(event.currentTarget.dataset.index);
    const delta = Number(event.currentTarget.dataset.delta) || 0;
    const rows = this.data.rows.map((row, rowIndex) => {
      if (rowIndex !== index) return row;
      return { ...row, quantity: Math.max(1, Math.min(99, row.quantity + delta)) };
    });
    this.setData({ saved: false });
    this.recalcRows(rows);
  },

  onIntervalInput(event) {
    if (this.data.readOnly) return;
    const index = Number(event.currentTarget.dataset.index);
    const value = event.detail.value;
    const rows = this.data.rows.map((row, rowIndex) => (
      rowIndex === index ? { ...row, intervalDays: value } : row
    ));
    this.setData({ saved: false });
    this.recalcRows(rows);
  },

  addRow() {
    if (this.data.readOnly) return;
    const rows = this.data.rows.concat(this.createRow());
    this.setData({ saved: false });
    this.recalcRows(rows);
  },

  removeRow(event) {
    if (this.data.readOnly) return;
    const index = Number(event.currentTarget.dataset.index);
    if (this.data.rows.length <= 1) {
      wx.showToast({ title: '至少保留一行治疗项目', icon: 'none' });
      return;
    }
    const row = this.data.rows[index];
    wx.showModal({
      title: '删除项目',
      content: row && row.serviceName ? `确定删除「${row.serviceName}」这一行吗？` : '确定删除这一行项目吗？',
      success: (res) => {
        if (!res.confirm) return;
        const rows = this.data.rows.filter((item, itemIndex) => itemIndex !== index);
        this.setData({ saved: false });
        this.recalcRows(rows);
      },
    });
  },

  validate() {
    const title = String(this.data.title || '').trim();
    if (!title) {
      wx.showToast({ title: '请输入方案名称', icon: 'none' });
      return null;
    }
    if (!this.data.patientId) {
      wx.showToast({ title: '缺少患者信息', icon: 'none' });
      return null;
    }
    const items = [];
    for (let index = 0; index < this.data.rows.length; index += 1) {
      const row = this.data.rows[index];
      if (!row.serviceId) {
        wx.showToast({ title: `第 ${index + 1} 行请选择诊疗项目`, icon: 'none' });
        return null;
      }
      const intervalDays = Number(row.intervalDays);
      items.push({
        serviceId: row.serviceId,
        toothCode: row.toothCode || '',
        step: row.step,
        quantity: row.quantity,
        intervalDays: Number.isFinite(intervalDays) && intervalDays > 0 ? Math.floor(intervalDays) : 0,
      });
    }
    if (!items.length) {
      wx.showToast({ title: '请至少添加一行治疗项目', icon: 'none' });
      return null;
    }
    return { title, items };
  },

  buildPayload() {
    return {
      title: String(this.data.title || '').trim(),
      items: this.data.rows.map((row) => {
        const intervalDays = Number(row.intervalDays);
        return {
          serviceId: row.serviceId,
          toothCode: row.toothCode || '',
          step: row.step,
          quantity: row.quantity,
          intervalDays: Number.isFinite(intervalDays) && intervalDays > 0 ? Math.floor(intervalDays) : 0,
        };
      }),
    };
  },

  async savePlan() {
    const payload = this.buildPayload();
    let result = null;
    if (this.data.planId) {
      result = await planService.update(this.data.planId, payload);
    } else {
      result = await planService.create({
        patientId: this.data.patientId,
        title: payload.title,
        items: payload.items,
      });
    }
    const plan = (result && result.plan) || this.data.plan;
    this.setData({
      planId: plan ? plan.id : this.data.planId,
      plan,
      saved: true,
      planNo: plan ? plan.no : this.data.planNo,
    });
    return plan;
  },

  async saveDraft() {
    if (this.data.readOnly || this.data.saving || this.data.submitting) return;
    if (!this.validate()) return;
    this.setData({ saving: true });
    try {
      await this.savePlan();
      wx.showToast({ title: '草稿已保存', icon: 'success' });
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ saving: false });
    }
  },

  submitToPatient() {
    if (this.data.readOnly || this.data.submitting || this.data.saving) return;
    const payload = this.validate();
    if (!payload) return;
    const content = this.data.highRiskCount
      ? '本方案含高风险项目，提交后患者需在患者端阅读并勾选知情同意后才能确认。确认提交吗？'
      : '提交后患者将在「治疗方案」中查看并确认，确认提交吗？';
    wx.showModal({
      title: '提交患者确认',
      content,
      confirmText: '提交',
      success: (res) => {
        if (res.confirm) this.doSubmit();
      },
    });
  },

  async doSubmit() {
    this.setData({ submitting: true });
    try {
      const plan = await this.savePlan();
      if (!plan || !plan.id) throw new Error('方案不存在');
      await planService.submit(plan.id);
      this.setData({ submitting: false });
      wx.showModal({
        title: '已提交患者确认',
        content: this.data.highRiskCount
          ? '方案已通知患者确认；含高风险项目，患者需阅读并勾选知情同意后才能确认。'
          : '方案已通知患者确认，等待患者在「治疗方案」中查看。',
        showCancel: false,
        confirmText: '返回',
        success: () => this.goBack(),
      });
    } catch (error) {
      this.setData({ submitting: false });
    }
  },

  openPlanDetail() {
    if (this.data.planId) {
      wx.navigateTo({ url: `/pages/plan/detail?id=${this.data.planId}` });
    }
  },

  goBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/home/home' }),
    });
  },
});
