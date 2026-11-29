function setUnread(count) {
  const badge = Number(count) > 99 ? '99+' : String(Number(count) || 0);
  if (Number(count) > 0) {
    wx.setTabBarBadge({ index: 1, text: badge, fail: () => {} });
  } else {
    wx.removeTabBarBadge({ index: 1, fail: () => {} });
  }
}

module.exports = { setUnread };
