const planService = require('../../services/plans');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, money, relativeTime,
} = require('../../utils/format');

Page({
  data: {
    loading: true,
    id: 0,
    role: '',
    isPatient: false,
    isDoctor: false,
    isStaff: false,
    submitting: false,
    plan: null,
    itemGroups: [],
    visits: [],
    progressPercent: 0,
    progressText: '',
    consentText: '',
    requiresConsent: false,
    hasConsent: false,
    consentChecked: false,
    showConfirmPanel: false,
    showRejectBtn: false,
    showSubmitBtn: false,
    showEditBtn: false,
    showTerminateBtn: false,
    showAnyAction: false,
    confirmDisabled: false,
    confirmHint: '',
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
      isStaff: user.role !== 'patient',
    });
    if (!this.id) {
      this.setData({ loading: false });
      wx.showToast({ title: '缺少方案信息', icon: 'none' });
      return;
    }
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const result = await planService.detail(this.id);
      const raw = result.plan || {};
      const progress = result.progress || { totalSteps: 0, completedSteps: 0, completedStepList: [], currentStep: null };
      const completedStepList = progress.completedStepList || [];
      const plan = {
        ...raw,
        totalText: money(raw.totalCents),
        paidText: money(raw.paidCents),
        remainingText: money(Math.max(0, Number(raw.totalCents || 0) - Number(raw.paidCents || 0))),
        createdText: raw.createdAt ? relativeTime(raw.createdAt) : '',
        confirmedText: raw.confirmedAt ? relativeTime(raw.confirmedAt) : '',
        submittedText: raw.submittedAt ? relativeTime(raw.submittedAt) : '',
        rejectedReasonText: raw.rejectedReason || '',
        terminatedReasonText: raw.terminatedReason || '',
        doctorLine: `${raw.doctorName || '牙医'}${raw.doctorTitle ? ` · ${raw.doctorTitle}` : ''} · ${raw.storeName || ''}`,
        patientLine: raw.patientName || '',
      };
      const groups = [];
      const groupMap = new Map();
      for (const item of result.items || []) {
        const step = Number(item.step || 1);
        if (!groupMap.has(step)) {
          const group = { step, title: `第 ${step} 次`, items: [], totalCents: 0 };
          groupMap.set(step, group);
          groups.push(group);
        }
        const group = groupMap.get(step);
        const amount = Number(item.amountCents || 0);
        group.totalCents += amount;
        group.items.push({
          id: item.id,
          name: item.name,
          toothText: item.toothCode ? `牙位 ${item.toothCode}` : '未指定牙位',
          quantity: item.quantity,
          amountText: money(amount),
          unitPriceText: money(item.unitPriceCents),
          isHighRisk: Boolean(item.isHighRisk),
        });
      }
      groups.sort((a, b) => a.step - b.step);
      const itemGroups = groups.map((group) => {
        const completed = completedStepList.includes(group.step);
        const current = !completed && progress.currentStep === group.step;
        return {
          step: group.step,
          title: group.title,
          items: group.items,
          totalText: money(group.totalCents),
          completed,
          current,
          statusLabel: completed ? '已完成' : (current ? '当前阶段' : '待开始'),
          tone: completed ? 'green' : (current ? 'teal' : 'gray'),
        };
      });
      const totalSteps = Number(progress.totalSteps || 0);
      const completedSteps = Number(progress.completedSteps || 0);
      const progressPercent = totalSteps ? Math.round((completedSteps / totalSteps) * 100) : 0;
      const consent = result.consent || null;
      const consentText = consent
        ? `已于 ${relativeTime(consent.confirmedAt)} 签署知情同意（版本 ${consent.contentVersion || 'v1'}）`
        : (raw.requiresConsent ? '尚未签署知情同意书' : '本方案无需额外签署知情同意');
      this.setData({
        loading: false,
        plan,
        itemGroups,
        visits: (result.visits || []).map((visit) => ({
          id: visit.id,
          dateText: dateLabel(visit.date),
          diagnosisText: visit.diagnosis || '诊断待完善',
          stepText: visit.plan_step ? `第 ${visit.plan_step} 次` : '',
        })),
        progressPercent,
        progressText: `已完成 ${completedSteps} / ${totalSteps} 次治疗`,
        consentText,
        requiresConsent: Boolean(raw.requiresConsent),
        hasConsent: Boolean(raw.hasConsent),
        consentChecked: false,
      });
      this.applyFlags(plan, Boolean(result.canConfirm));
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  applyFlags(plan, canConfirm) {
    const requiresConsent = Boolean(plan.requiresConsent);
    const showConfirmPanel = this.data.isPatient && canConfirm;
    const showRejectBtn = showConfirmPanel;
    const showSubmitBtn = this.data.isDoctor && plan.status === 'draft' && !plan.submittedAt;
    const showEditBtn = this.data.isDoctor && plan.status === 'draft';
    const showTerminateBtn = this.data.isDoctor && (plan.status === 'agreed' || plan.status === 'active');
    const confirmDisabled = requiresConsent && !this.data.consentChecked;
    this.setData({
      showConfirmPanel,
      showRejectBtn,
      showSubmitBtn,
      showEditBtn,
      showTerminateBtn,
      showAnyAction: showConfirmPanel || showRejectBtn || showSubmitBtn || showEditBtn || showTerminateBtn,
      confirmDisabled,
      confirmHint: confirmDisabled ? '请先阅读并勾选知情同意书' : '确认后即可开始治疗',
    });
  },

  editPlan() {
    const plan = this.data.plan || {};
    wx.navigateTo({
      url: `/pages/doc/plan-form?id=${this.id}&patientId=${plan.patientId}`,
    });
  },

  toggleConsent() {
    const consentChecked = !this.data.consentChecked;
    this.setData({
      consentChecked,
      confirmDisabled: this.data.requiresConsent && !consentChecked,
      confirmHint: this.data.requiresConsent && !consentChecked ? '请先阅读并勾选知情同意书' : '确认后即可开始治疗',
    });
  },

  confirm() {
    if (this.data.submitting) return;
    if (this.data.confirmDisabled) {
      wx.showToast({ title: this.data.confirmHint, icon: 'none' });
      return;
    }
    wx.showModal({
      title: '确认治疗方案',
      content: '确认后医生会按方案开始治疗，相关费用以实际收费单为准。确定确认吗？',
      success: (res) => {
        if (!res.confirm) return;
        this.runAction(() => planService.confirm(this.id, this.data.consentChecked), '方案已确认');
      },
    });
  },

  reject() {
    wx.showModal({
      title: '拒绝治疗方案',
      content: '请填写拒绝原因，医生会收到通知并可与您沟通调整。',
      editable: true,
      placeholderText: '例如：希望调整治疗时间或费用',
      success: (res) => {
        if (!res.confirm) return;
        const reason = String(res.content || '').trim();
        if (!reason) {
          wx.showToast({ title: '请填写拒绝原因', icon: 'none' });
          return;
        }
        this.runAction(() => planService.reject(this.id, reason), '已提交拒绝意见');
      },
    });
  },

  submitPlan() {
    wx.showModal({
      title: '提交患者确认',
      content: '提交后患者会收到待确认通知，确认前方案不可修改。确定提交吗？',
      success: (res) => {
        if (!res.confirm) return;
        this.runAction(() => planService.submit(this.id), '已提交患者确认');
      },
    });
  },

  terminate() {
    wx.showModal({
      title: '终止治疗方案',
      content: '请填写终止原因，终止后患者会收到通知。',
      editable: true,
      placeholderText: '例如：患者转诊或调整治疗计划',
      success: (res) => {
        if (!res.confirm) return;
        const reason = String(res.content || '').trim();
        if (!reason) {
          wx.showToast({ title: '请填写终止原因', icon: 'none' });
          return;
        }
        this.runAction(() => planService.terminate(this.id, reason), '方案已终止');
      },
    });
  },

  async runAction(task, successText) {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    try {
      await task();
      wx.showToast({ title: successText, icon: 'success' });
      await this.load();
    } catch (error) {
      // 请求层已提示
    } finally {
      this.setData({ submitting: false });
    }
  },

  openVisit(event) {
    const { id } = event.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/record/detail?id=${id}` });
  },
});
