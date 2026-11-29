const visitService = require('../../services/visits');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, weekdayLabel, statusMeta, money,
} = require('../../utils/format');

const TAB_META = {
  record: {
    list: '病历',
    emptyText: '还没有病历记录',
    emptyHint: '就诊完成后，医生填写的病历会出现在这里',
  },
  report: {
    list: '检查报告',
    emptyText: '还没有检查报告',
    emptyHint: '就诊时上传的检查照片和检查结论会汇总在这里',
  },
};

Page({
  data: {
    role: '',
    isPatient: true,
    isStaff: false,
    activeTab: 'record',
    tabs: [
      { key: 'record', label: '病历' },
      { key: 'report', label: '检查报告' },
    ],
    list: [],
    loading: true,
    loadingMore: false,
    page: 1,
    total: 0,
    hasMore: false,
    emptyText: TAB_META.record.emptyText,
    emptyHint: TAB_META.record.emptyHint,
    noteText: '',
  },

  onLoad(options) {
    this.patientId = Number(options.patientId || 0) || 0;
    const tab = options.tab === 'report' ? 'report' : 'record';
    this.setData({ activeTab: tab });
  },

  onShow() {
    if (!requireLogin()) return;
    const user = getUser();
    const isPatient = user.role === 'patient';
    const roleNames = { front: '本门店', doctor: '本人接诊', admin: '全连锁', patient: '本人' };
    this.setData({
      role: user.role,
      isPatient,
      isStaff: !isPatient,
      noteText: `数据范围：${roleNames[user.role] || '本人'}的病历与检查报告。`,
    });
    this.load(true);
  },

  switchTab(event) {
    const key = event.currentTarget.dataset.key;
    if (!key || key === this.data.activeTab) return;
    const meta = TAB_META[key] || TAB_META.record;
    this.setData({
      activeTab: key,
      emptyText: meta.emptyText,
      emptyHint: meta.emptyHint,
    }, () => this.load(true));
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading && !this.data.loadingMore) this.load(false);
  },

  async load(reset) {
    if (reset) {
      this.setData({ loading: true, page: 1 });
    } else {
      this.setData({ loadingMore: true });
    }
    const page = reset ? 1 : this.data.page + 1;
    const params = { page, pageSize: this.data.activeTab === 'report' ? 50 : 20 };
    if (this.data.isStaff && this.patientId) params.patientId = this.patientId;
    try {
      const result = await visitService.list(params);
      const mapped = (result.list || []).map((item) => this.mapItem(item));
      const filtered = this.data.activeTab === 'report'
        ? mapped.filter((item) => item.hasReport)
        : mapped;
      const list = reset ? filtered : this.data.list.concat(filtered);
      const total = Number(result.total || 0);
      this.setData({
        list,
        total,
        page,
        loading: false,
        loadingMore: false,
        hasMore: page * params.pageSize < total,
      });
    } catch (error) {
      this.setData({ loading: false, loadingMore: false });
    }
  },

  mapItem(visit) {
    const photos = Array.isArray(visit.photos) ? visit.photos : [];
    const hasExam = Boolean(visit.examResult && String(visit.examResult).trim());
    const hasReport = photos.length > 0 || hasExam;
    const displaySummary = this.data.activeTab === 'report'
      ? (visit.examResult || visit.chiefComplaint || '未填写检查结果')
      : (visit.chiefComplaint || visit.diagnosis || '未填写主诉');
    const billMeta = visit.billStatus ? statusMeta('bill', visit.billStatus) : null;
    const itemsCount = Number(visit.itemCount || 0);
    return {
      id: visit.id,
      status: visit.status === 'draft' ? 'draft' : 'completed',
      dateText: dateLabel(visit.date, false),
      weekdayText: weekdayLabel(visit.date),
      titleText: visit.diagnosis || '诊断待医生完善',
      doctorLine: this.data.isPatient
        ? `${visit.doctorName || '牙医'} · ${visit.storeName || ''}`
        : `${visit.patientName || '患者'} · ${visit.doctorName || '牙医'} · ${visit.storeName || ''}`,
      summaryText: displaySummary,
      hasReport,
      hasExam,
      photosText: photos.length ? `检查照片 ${photos.length} 张` : '',
      examTag: hasExam ? '含检查结论' : '',
      billStatusText: billMeta ? `收费单 ${billMeta.label}` : '',
      planText: visit.planId ? '关联治疗方案' : '',
      totalText: itemsCount ? `${money(visit.totalCents || 0)}` : '',
      isDraft: visit.status === 'draft',
    };
  },

  openDetail(event) {
    const { id } = event.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/record/detail?id=${id}` });
  },
});
