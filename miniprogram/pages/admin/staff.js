const staffService = require('../../services/staff');
const publicService = require('../../services/public');
const { requireRole, getUser } = require('../../utils/auth');
const { roleLabel } = require('../../utils/format');

const ROLE_TABS = [
  { key: '', label: '全部' },
  { key: 'front', label: '前台' },
  { key: 'doctor', label: '牙医' },
  { key: 'admin', label: '管理者' },
];

const ROLE_OPTIONS = [
  { value: 'front', label: '前台' },
  { value: 'doctor', label: '牙医' },
  { value: 'admin', label: '管理者' },
];

const STATUS_OPTIONS = [
  { value: '', label: '全部状态' },
  { value: 'active', label: '在职' },
  { value: 'disabled', label: '已停用' },
];

function defaultEditor() {
  return {
    show: false,
    mode: 'create',
    id: null,
    account: '',
    password: '123456',
    role: 'front',
    roleLabel: '前台',
    roleIndex: 0,
    name: '',
    phone: '',
    storeIndex: 0,
    storeLabel: '',
    title: '',
    intro: '',
  };
}

Page({
  data: {
    currentUser: {},
    roleTabs: ROLE_TABS,
    roleFilter: '',
    stores: [],
    storeOptions: [{ id: 0, name: '全部门店' }],
    storeIndex: 0,
    storeFilterLabel: '全部门店',
    statusOptions: STATUS_OPTIONS,
    statusIndex: 0,
    statusFilterLabel: '全部状态',
    keyword: '',
    loading: true,
    submitting: false,
    list: [],
    activeCount: 0,
    disabledCount: 0,
    roleOptions: ROLE_OPTIONS,
    editor: defaultEditor(),
  },

  onLoad() {
    if (!requireRole('admin')) return;
    this.setData({ currentUser: getUser() || {} });
    this.loadStores();
  },

  onShow() {
    if (!requireRole('admin')) return;
    this.load();
  },

  onPullDownRefresh() {
    this.load().finally(() => wx.stopPullDownRefresh());
  },

  async loadStores() {
    try {
      const result = await publicService.stores();
      const stores = (result.list || []).map((store) => ({ id: store.id, name: store.name }));
      this.setData({
        stores,
        storeOptions: [{ id: 0, name: '全部门店' }].concat(stores),
        storeFilterLabel: this.data.storeIndex > 0 && stores[this.data.storeIndex - 1]
          ? stores[this.data.storeIndex - 1].name
          : '全部门店',
      });
    } catch (error) {
      // 错误提示由请求层处理
    }
  },

  async load() {
    this.setData({ loading: true });
    try {
      const store = this.data.storeOptions[this.data.storeIndex];
      const result = await staffService.list({
        role: this.data.roleFilter || '',
        storeId: store && store.id ? store.id : '',
        status: STATUS_OPTIONS[this.data.statusIndex].value || '',
        keyword: this.data.keyword || '',
      });
      const selfId = Number((getUser() || {}).id || 0);
      const list = (result.list || []).map((user) => ({
        id: user.id,
        account: user.account,
        name: user.name,
        role: user.role,
        roleName: roleLabel(user.role),
        phone: user.phone || '',
        title: user.title || '',
        intro: user.intro || '',
        storeId: user.storeId,
        storeName: user.storeName || (user.role === 'admin' ? '连锁总部' : '未分配门店'),
        status: user.status,
        isActive: user.status === 'active',
        statusText: user.status === 'active' ? '在职' : '已停用',
        isSelf: Number(user.id) === selfId,
        initial: (user.name || '?').slice(0, 1),
      }));
      this.setData({
        loading: false,
        list,
        activeCount: list.filter((item) => item.isActive).length,
        disabledCount: list.filter((item) => !item.isActive).length,
      });
    } catch (error) {
      this.setData({ loading: false });
    }
  },

  switchRole(event) {
    const roleFilter = event.currentTarget.dataset.key;
    if (roleFilter === this.data.roleFilter) return;
    this.setData({ roleFilter }, () => this.load());
  },

  onStoreChange(event) {
    const storeIndex = Number(event.detail.value);
    const store = this.data.storeOptions[storeIndex];
    this.setData({ storeIndex, storeFilterLabel: store ? store.name : '全部门店' }, () => this.load());
  },

  onStatusChange(event) {
    const statusIndex = Number(event.detail.value);
    const status = STATUS_OPTIONS[statusIndex];
    this.setData({ statusIndex, statusFilterLabel: status ? status.label : '全部状态' }, () => this.load());
  },

  onKeywordInput(event) {
    this.setData({ keyword: event.detail.value });
  },

  search() {
    this.load();
  },

  openCreate() {
    const editor = defaultEditor();
    editor.show = true;
    editor.mode = 'create';
    editor.storeLabel = this.data.stores[0] ? this.data.stores[0].name : '';
    this.setData({ editor });
  },

  openEdit(event) {
    const id = Number(event.currentTarget.dataset.id);
    const user = this.data.list.find((item) => Number(item.id) === id);
    if (!user) return;
    const storeIndex = user.storeId
      ? Math.max(0, this.data.stores.findIndex((store) => Number(store.id) === Number(user.storeId)))
      : 0;
    const roleIndex = ROLE_OPTIONS.findIndex((item) => item.value === user.role);
    this.setData({
      editor: {
        show: true,
        mode: 'edit',
        id: user.id,
        account: user.account,
        password: '',
        role: user.role,
        roleLabel: user.roleName,
        roleIndex: roleIndex >= 0 ? roleIndex : 0,
        name: user.name,
        phone: user.phone,
        storeIndex,
        storeLabel: this.data.stores[storeIndex] ? this.data.stores[storeIndex].name : '',
        title: user.title,
        intro: user.intro,
      },
    });
  },

  closeEditor() {
    if (this.data.submitting) return;
    this.setData({ 'editor.show': false });
  },

  onEditorInput(event) {
    const field = event.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ [`editor.${field}`]: event.detail.value });
  },

  onEditorRoleChange(event) {
    const roleIndex = Number(event.detail.value);
    const role = ROLE_OPTIONS[roleIndex];
    this.setData({
      'editor.roleIndex': roleIndex,
      'editor.role': role.value,
      'editor.roleLabel': role.label,
    });
  },

  onEditorStoreChange(event) {
    const storeIndex = Number(event.detail.value);
    const store = this.data.stores[storeIndex];
    this.setData({
      'editor.storeIndex': storeIndex,
      'editor.storeLabel': store ? store.name : '',
    });
  },

  editorPayload() {
    const editor = this.data.editor;
    const payload = {
      name: String(editor.name || '').trim(),
      phone: String(editor.phone || '').trim(),
      title: String(editor.title || '').trim(),
      intro: String(editor.intro || '').trim(),
    };
    if (editor.role !== 'admin') {
      const store = this.data.stores[editor.storeIndex];
      payload.storeId = store ? store.id : null;
    }
    return payload;
  },

  async saveStaff() {
    if (this.data.submitting) return;
    const editor = this.data.editor;
    if (!editor.name.trim()) {
      wx.showToast({ title: '请输入姓名', icon: 'none' });
      return;
    }
    if (editor.role !== 'admin') {
      const store = this.data.stores[editor.storeIndex];
      if (!store) {
        wx.showToast({ title: '请选择归属门店', icon: 'none' });
        return;
      }
    }
    const payload = this.editorPayload();
    if (editor.mode === 'create') {
      const account = String(editor.account || '').trim();
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(account)) {
        wx.showToast({ title: '账号需为 3-20 位字母/数字/下划线', icon: 'none' });
        return;
      }
      if (String(editor.password || '').length < 6) {
        wx.showToast({ title: '初始密码至少 6 位', icon: 'none' });
        return;
      }
      payload.account = account;
      payload.password = String(editor.password);
      payload.role = editor.role;
    }
    this.setData({ submitting: true });
    try {
      if (editor.mode === 'create') {
        await staffService.create(payload);
        wx.showToast({ title: '账号已创建', icon: 'success' });
      } else {
        await staffService.update(editor.id, payload);
        wx.showToast({ title: '账号已更新', icon: 'success' });
      }
      this.setData({ 'editor.show': false });
      await this.load();
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  toggleUser(event) {
    const id = Number(event.currentTarget.dataset.id);
    const user = this.data.list.find((item) => Number(item.id) === id);
    if (!user || this.data.submitting) return;
    if (user.isSelf) {
      wx.showToast({ title: '不能停用当前登录账号', icon: 'none' });
      return;
    }
    if (!user.isActive) {
      this.doToggle(user);
      return;
    }
    wx.showModal({
      title: '停用账号',
      content: `停用后 ${user.name}（${user.account}）将无法登录系统，历史数据保留。确定停用吗？`,
      confirmText: '停用',
      confirmColor: '#B42318',
      success: (res) => {
        if (res.confirm) this.doToggle(user);
      },
    });
  },

  async doToggle(user) {
    this.setData({ submitting: true });
    try {
      const result = await staffService.toggle(user.id);
      wx.showToast({ title: result.status === 'active' ? '账号已启用' : '账号已停用', icon: 'none' });
      await this.load();
    } catch (error) {
      // 错误提示由请求层处理
    } finally {
      this.setData({ submitting: false });
    }
  },

  resetPassword(event) {
    const id = Number(event.currentTarget.dataset.id);
    const user = this.data.list.find((item) => Number(item.id) === id);
    if (!user || this.data.submitting) return;
    wx.showModal({
      title: '重置密码',
      content: `将账号 ${user.account}（${user.name}）的密码重置为 123456，并请提醒本人登录后修改。确定重置吗？`,
      confirmText: '重置',
      confirmColor: '#B42318',
      success: async (res) => {
        if (!res.confirm) return;
        this.setData({ submitting: true });
        try {
          const result = await staffService.resetPassword(user.id, '123456');
          wx.showModal({
            title: '重置成功',
            content: `${user.name} 的新密码为：${(result && result.password) || '123456'}，请尽快通知本人。`,
            showCancel: false,
          });
        } catch (error) {
          // 错误提示由请求层处理
        } finally {
          this.setData({ submitting: false });
        }
      },
    });
  },

  noop() {},
});
