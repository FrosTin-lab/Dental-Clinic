const publicService = require('../../services/public');
const appointmentService = require('../../services/appointments');
const patientService = require('../../services/patients');
const { requireLogin, getUser } = require('../../utils/auth');
const {
  dateLabel, weekdayLabel, money, maskPhone, calcAge, todayString,
} = require('../../utils/format');

const GENDER_LABELS = { male: '男', female: '女', unknown: '未知' };
const TYPE_BY_CATEGORY = { 洁牙: 'cleaning', 正畸: 'followup', 复诊: 'followup' };

function serviceType(category) {
  return TYPE_BY_CATEGORY[category] || 'initial';
}

Page({
  data: {
    loading: true,
    role: '',
    mode: 'patient',
    isPatientMode: true,
    isStaffMode: false,
    isDoctorMode: false,
    modeNote: '',
    submitLabel: '提交预约申请',
    stores: [],
    storeNames: [],
    storeIndex: 0,
    storeId: 0,
    storeName: '',
    doctors: [],
    doctorId: 0,
    doctorName: '',
    lockedDoctor: null,
    days: [],
    selectedDate: '',
    selectedDateText: '',
    slots: [],
    selectedStartTime: '',
    availabilityLoading: false,
    serviceGroups: [],
    selectedService: null,
    selectedServiceId: 0,
    serviceName: '',
    servicePriceText: '',
    reason: '',
    patient: null,
    patientKeyword: '',
    patients: [],
    patientLoading: false,
    showPatientPicker: false,
    showServicePicker: false,
    submitting: false,
    submitDisabled: true,
    submitHint: '',
    summaryText: '',
    patientNameText: '本人',
  },

  onLoad(options) {
    this.options = options || {};
  },

  onShow() {
    if (!requireLogin()) return;
    if (this._started) return;
    this._started = true;
    const user = getUser();
    const role = user.role;
    let mode = 'front';
    if (role === 'patient') mode = 'patient';
    else if (role === 'doctor') mode = 'doctor';
    if (this.options.mode === 'doctor' && role === 'doctor') mode = 'doctor';
    if (this.options.mode === 'front' && (role === 'front' || role === 'admin')) mode = 'front';
    const isPatientMode = mode === 'patient';
    const isStaffMode = mode === 'front';
    const isDoctorMode = mode === 'doctor';
    const modeNote = isDoctorMode
      ? '医生账号不能代客创建预约，请引导患者在小程序内预约，或由前台在「新建预约」中操作。'
      : (isStaffMode ? '前台代约提交后状态直接为“已确认”，患者会收到站内通知。' : '提交后为“待确认”，牙医确认后会通过站内消息通知您。');
    this.setData({
      role,
      mode,
      isPatientMode,
      isStaffMode,
      isDoctorMode,
      submitLabel: isStaffMode ? '为患者创建预约' : '提交预约申请',
      modeNote,
    });
    this.presetDate = this.options.date || '';
    this.presetStart = this.options.startTime || '';
    if (isDoctorMode) this.bootDoctorMode();
    else this.boot();
  },

  async bootDoctorMode() {
    const user = getUser();
    this.lockedDoctorId = Number(user.id);
    let storeName = '';
    try {
      const result = await publicService.stores();
      const store = (result.list || []).find((item) => Number(item.id) === Number(user.storeId));
      if (store) storeName = store.name;
    } catch (error) {
      // 门店名称加载失败不影响时段查看
    }
    this.setData({
      loading: false,
      lockedDoctor: {
        id: user.id,
        name: user.name || '牙医',
        title: user.title || '口腔医生',
        storeName,
        initial: String(user.name || '医').slice(0, 1),
      },
    });
    await this.loadAvailability(this.lockedDoctorId);
  },

  async boot() {
    this.setData({ loading: true });
    try {
      const [storesResult, servicesResult] = await Promise.all([
        publicService.stores(),
        publicService.services(),
      ]);
      let stores = storesResult.list || [];
      let storeId = Number(this.options.storeId || 0);
      if (this.data.role === 'front') {
        const myStoreId = Number(getUser().storeId || 0);
        stores = stores.filter((store) => Number(store.id) === myStoreId);
        if (!storeId) storeId = myStoreId;
      }
      if (!stores.some((store) => Number(store.id) === storeId)) {
        storeId = stores[0] ? Number(stores[0].id) : 0;
      }
      let presetDoctorId = Number(this.options.doctorId || 0);
      if (presetDoctorId && this.data.role !== 'front') {
        try {
          const detail = await publicService.doctor(presetDoctorId);
          const doctorStoreId = Number(detail.doctor && detail.doctor.storeId ? detail.doctor.storeId : 0);
          if (doctorStoreId && stores.some((store) => Number(store.id) === doctorStoreId)) {
            storeId = doctorStoreId;
          }
        } catch (error) {
          // 医生信息加载失败时保留门店默认选择
        }
      }
      const store = stores.find((item) => Number(item.id) === storeId);
      this.setServices(servicesResult.list || []);
      this.setData({
        loading: false,
        stores,
        storeNames: stores.map((item) => item.name),
        storeIndex: Math.max(0, stores.findIndex((item) => Number(item.id) === storeId)),
        storeId,
        storeName: store ? store.name : '',
      });
      await this.loadDoctors(storeId, presetDoctorId);
      if (this.data.isStaffMode && this.options.patientId) {
        await this.loadPatientById(this.options.patientId);
      }
      this.updateSummary();
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  setServices(list) {
    const groups = [];
    const groupMap = new Map();
    const options = [];
    for (const service of list) {
      const category = service.category || '其他';
      const item = {
        id: service.id,
        name: service.name,
        category,
        priceCents: Number(service.priceCents || 0),
        priceText: money(service.priceCents),
        unit: service.unit || '次',
        durationMin: Number(service.durationMin || 0),
        isHighRisk: Boolean(service.isHighRisk),
      };
      options.push(item);
      if (!groupMap.has(category)) {
        const group = { category, items: [] };
        groupMap.set(category, group);
        groups.push(group);
      }
      groupMap.get(category).items.push(item);
    }
    this.serviceOptions = options;
    this.setData({ serviceGroups: groups });
  },

  async loadDoctors(storeId, presetDoctorId) {
    try {
      const result = await publicService.doctors(storeId);
      const doctors = (result.list || []).map((doctor) => ({
        id: doctor.id,
        name: doctor.name,
        title: doctor.title || '牙医',
        initial: String(doctor.name || '医').slice(0, 1),
        intro: doctor.intro || '',
      }));
      this.setData({ doctors });
      const target = doctors.find((doctor) => Number(doctor.id) === Number(presetDoctorId || 0));
      if (target) {
        this.setData({ doctorId: target.id, doctorName: target.name });
        await this.loadAvailability(target.id);
      } else {
        this.updateSummary();
      }
    } catch (error) {
      this.setData({ doctors: [] });
      this.updateSummary();
    }
  },

  async loadAvailability(doctorId) {
    this.setData({
      availabilityLoading: true,
      days: [],
      selectedDate: '',
      selectedDateText: '',
      slots: [],
      selectedStartTime: '',
    });
    try {
      const result = await publicService.availability(doctorId, { days: 7 });
      const rawDays = result.days || [];
      this.rawDays = rawDays;
      const days = rawDays.map((day) => {
        const count = Number(day.availableCount || 0);
        return {
          date: day.date,
          label: dateLabel(day.date, false),
          weekday: weekdayLabel(day.date),
          count,
          disabled: count <= 0,
        };
      });
      let selectedDate = '';
      if (this.presetDate && days.some((day) => day.date === this.presetDate)) selectedDate = this.presetDate;
      if (!selectedDate) {
        const first = days.find((day) => day.count > 0);
        selectedDate = first ? first.date : (days[0] ? days[0].date : '');
      }
      const dayData = rawDays.find((day) => day.date === selectedDate) || { slots: [] };
      let selectedStartTime = '';
      if (this.presetStart) {
        const matched = (dayData.slots || []).find((slot) => slot.startTime === this.presetStart && slot.status === 'available');
        if (matched) selectedStartTime = this.presetStart;
      }
      this.presetDate = '';
      this.presetStart = '';
      this.setData({
        availabilityLoading: false,
        days,
        selectedDate,
        selectedDateText: dateLabel(selectedDate),
        slots: dayData.slots || [],
        selectedStartTime,
      }, () => this.updateSummary());
    } catch (error) {
      this.setData({ availabilityLoading: false });
      this.updateSummary();
    }
  },

  onDateChange(event) {
    const date = event.detail.date;
    const day = (this.rawDays || []).find((item) => item.date === date) || { slots: [] };
    this.setData({
      selectedDate: date,
      selectedDateText: dateLabel(date),
      slots: day.slots || [],
      selectedStartTime: '',
    }, () => this.updateSummary());
  },

  onSelectSlot(event) {
    this.setData({ selectedStartTime: event.detail.startTime }, () => this.updateSummary());
  },

  onStoreChange(event) {
    const index = Number(event.detail.value || 0);
    const store = this.data.stores[index];
    if (!store) return;
    if (Number(store.id) === Number(this.data.storeId)) {
      this.setData({ storeIndex: index });
      return;
    }
    this.setData({
      storeIndex: index,
      storeId: Number(store.id),
      storeName: store.name,
      doctorId: 0,
      doctorName: '',
      days: [],
      selectedDate: '',
      selectedDateText: '',
      slots: [],
      selectedStartTime: '',
    }, () => {
      this.updateSummary();
      this.loadDoctors(store.id, 0);
    });
  },

  selectDoctor(event) {
    const id = Number(event.currentTarget.dataset.id);
    const doctor = this.data.doctors.find((item) => Number(item.id) === id);
    if (!doctor) return;
    this.setData({
      doctorId: doctor.id,
      doctorName: doctor.name,
      days: [],
      selectedDate: '',
      selectedDateText: '',
      slots: [],
      selectedStartTime: '',
    }, () => {
      this.updateSummary();
      this.loadAvailability(doctor.id);
    });
  },

  openServicePicker() {
    this.setData({ showServicePicker: true });
  },

  closeServicePicker() {
    this.setData({ showServicePicker: false });
  },

  onServiceTap(event) {
    const id = Number(event.currentTarget.dataset.id);
    const service = (this.serviceOptions || []).find((item) => Number(item.id) === id);
    if (!service) return;
    this.setData({
      selectedService: service,
      selectedServiceId: service.id,
      serviceName: service.name,
      servicePriceText: service.priceText,
      showServicePicker: false,
    }, () => this.updateSummary());
  },

  onReasonInput(event) {
    this.setData({ reason: event.detail.value }, () => this.updateSummary());
  },

  openPatientPicker() {
    this.setData({ showPatientPicker: true, patientKeyword: '', patients: [] });
    this.loadPatients('');
  },

  closePatientPicker() {
    this.setData({ showPatientPicker: false });
  },

  onPatientKeywordInput(event) {
    this.setData({ patientKeyword: event.detail.value });
  },

  searchPatients() {
    this.loadPatients(this.data.patientKeyword);
  },

  async loadPatients(keyword) {
    this.setData({ patientLoading: true });
    try {
      const result = await patientService.list({ keyword: keyword || '', page: 1, pageSize: 20 });
      const patients = (result.list || []).map((patient) => this.mapPatient(patient));
      this.setData({ patients, patientLoading: false });
    } catch (error) {
      this.setData({ patients: [], patientLoading: false });
    }
  },

  mapPatient(patient) {
    const age = calcAge(patient.birthDate);
    return {
      id: patient.id,
      name: patient.name,
      initial: String(patient.name || '患').slice(0, 1),
      genderText: GENDER_LABELS[patient.gender] || '未知',
      ageText: age === '' ? '' : `${age}岁`,
      phoneMasked: maskPhone(patient.phone),
      allergyText: patient.allergy && patient.allergy !== '无' ? patient.allergy : '',
      storeId: Number(patient.storeId || 0),
      storeName: patient.storeName || '',
    };
  },

  async loadPatientById(patientId) {
    try {
      const result = await patientService.detail(patientId);
      if (result && result.patient) {
        this.setData({ patient: this.mapPatient(result.patient) }, () => this.updateSummary());
      }
    } catch (error) {
      // 患者预选失败时由前台手动搜索
    }
  },

  selectPatient(event) {
    const id = Number(event.currentTarget.dataset.id);
    const patient = this.data.patients.find((item) => Number(item.id) === id);
    if (!patient) return;
    const storeChanged = patient.storeId && Number(patient.storeId) !== Number(this.data.storeId)
      && this.data.role !== 'front';
    if (storeChanged) {
      this.setData({
        patient,
        showPatientPicker: false,
        storeId: patient.storeId,
        storeName: patient.storeName,
        storeIndex: Math.max(0, this.data.stores.findIndex((store) => Number(store.id) === patient.storeId)),
        doctorId: 0,
        doctorName: '',
        days: [],
        selectedDate: '',
        selectedDateText: '',
        slots: [],
        selectedStartTime: '',
      }, () => {
        this.updateSummary();
        this.loadDoctors(patient.storeId, 0);
      });
      return;
    }
    this.setData({ patient, showPatientPicker: false }, () => this.updateSummary());
  },

  updateSummary() {
    const {
      isStaffMode, storeId, storeName, doctorId, doctorName, selectedDate, selectedStartTime,
      selectedService, reason, patient,
    } = this.data;
    const missing = [];
    if (!storeId) missing.push('门店');
    if (!doctorId) missing.push('牙医');
    if (!selectedDate) missing.push('日期');
    if (!selectedStartTime) missing.push('时段');
    if (!selectedService) missing.push('诊疗项目');
    if (!String(reason || '').trim()) missing.push('就诊事由');
    if (isStaffMode && !patient) missing.push('患者');
    const submitDisabled = missing.length > 0;
    const parts = [];
    if (isStaffMode && patient) parts.push(patient.name);
    if (storeName) parts.push(storeName);
    if (doctorName) parts.push(doctorName);
    if (selectedDate) parts.push(`${dateLabel(selectedDate, false)}${selectedStartTime ? ` ${selectedStartTime}` : ''}`);
    const summaryText = parts.length ? parts.join(' · ') : '还没有选择预约信息';
    const submitHint = submitDisabled
      ? `还需填写：${missing.join('、')}`
      : (isStaffMode ? '提交后预约直接确认' : '提交后等待牙医确认');
    const patientNameText = isStaffMode
      ? (patient ? patient.name : '未选择')
      : '本人';
    this.setData({ submitDisabled, summaryText, submitHint, patientNameText });
  },

  async submit() {
    if (this.data.submitting) return;
    if (this.data.submitDisabled) {
      wx.showToast({ title: this.data.submitHint || '请完善预约信息', icon: 'none' });
      return;
    }
    const service = this.data.selectedService;
    const reason = `【${service.name}】${String(this.data.reason || '').trim()}`.slice(0, 100);
    const payload = {
      doctorId: this.data.doctorId,
      date: this.data.selectedDate,
      startTime: this.data.selectedStartTime,
      type: serviceType(service.category),
      reason,
    };
    if (this.data.isStaffMode) payload.patientId = this.data.patient.id;
    this.setData({ submitting: true });
    try {
      const result = await appointmentService.create(payload);
      const appointment = (result && result.appointment) || {};
      wx.showToast({
        title: this.data.isStaffMode ? '预约成功，已确认' : '预约已提交',
        icon: 'success',
        duration: 1200,
      });
      setTimeout(() => {
        wx.redirectTo({ url: `/pages/appointment/detail?id=${appointment.id}` });
      }, 700);
    } catch (error) {
      this.setData({ submitting: false });
    }
  },

  resetForm() {
    wx.showModal({
      title: '重置预约信息',
      content: '将清空已选的牙医、日期、时段、项目和事由。',
      success: (res) => {
        if (!res.confirm) return;
        this.setData({
          doctorId: 0,
          doctorName: '',
          days: [],
          selectedDate: '',
          selectedDateText: '',
          slots: [],
          selectedStartTime: '',
          selectedService: null,
          selectedServiceId: 0,
          serviceName: '',
          servicePriceText: '',
          reason: '',
          patient: this.data.isStaffMode ? null : this.data.patient,
        }, () => this.updateSummary());
      },
    });
  },

  openLockedDoctorSlots() {
    this.loadAvailability(this.lockedDoctorId);
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.reLaunch({ url: '/pages/home/home' });
      },
    });
  },

  goMyAppointments() {
    wx.navigateTo({ url: '/pages/appointment/list' });
  },

  noop() {},
});
