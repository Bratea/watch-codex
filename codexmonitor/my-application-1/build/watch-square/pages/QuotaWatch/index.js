let $style$1130659884 = {
  "@info": {
    "styleObjectId": 1130659884
  }
};
const $app_style$1130659884 = $style$1130659884;
const quotaConfig = {
  apiBaseUrl: "http://192.168.1.14:3000",
  readToken: "dev-read"
};
const fetch = $app_require$("@app-module/system.fetch");
const RING_TOTAL = 96;
const mockQuota = {
  five_hour: {
    limit: 80,
    used: 32,
    remaining: 48,
    reset_at: "2026-07-03T18:20:00.000Z"
  },
  weekly: {
    limit: 500,
    used: 210,
    remaining: 290,
    reset_at: "2026-07-06T00:00:00.000Z"
  },
  subscription: {
    ends_at: "2026-08-18T00:00:00.000Z",
    days_left: 46
  },
  warnings: {
    five_hour_low: false,
    weekly_low: false,
    subscription_expiring: false
  },
  alerts: []
};
const $app_script$1130659884 = {
  data: function dataFun() {
    return {
      page: 0,
      quota: mockQuota,
      label: "5小时额度",
      percentText: "60%",
      valueText: "剩余 48 / 80",
      subtitle: "当前窗口",
      resetText: "18:20 重置 - 已同步",
      alertText: "",
      r0: "ring-dot ring-dot-0",
      r1: "ring-dot ring-dot-1",
      r2: "ring-dot ring-dot-2",
      r3: "ring-dot ring-dot-3",
      r4: "ring-dot ring-dot-4",
      r5: "ring-dot ring-dot-5",
      r6: "ring-dot ring-dot-6",
      r7: "ring-dot ring-dot-7",
      r8: "ring-dot ring-dot-8",
      r9: "ring-dot ring-dot-9",
      r10: "ring-dot ring-dot-10",
      r11: "ring-dot ring-dot-11",
      r12: "ring-dot ring-dot-12",
      r13: "ring-dot ring-dot-13",
      r14: "ring-dot ring-dot-14",
      r15: "ring-dot ring-dot-15",
      r16: "ring-dot ring-dot-16",
      r17: "ring-dot ring-dot-17",
      r18: "ring-dot ring-dot-18",
      r19: "ring-dot ring-dot-19",
      r20: "ring-dot ring-dot-20",
      r21: "ring-dot ring-dot-21",
      r22: "ring-dot ring-dot-22",
      r23: "ring-dot ring-dot-23",
      r24: "ring-dot ring-dot-24",
      r25: "ring-dot ring-dot-25",
      r26: "ring-dot ring-dot-26",
      r27: "ring-dot ring-dot-27",
      r28: "ring-dot ring-dot-28",
      r29: "ring-dot ring-dot-29",
      r30: "ring-dot ring-dot-30",
      r31: "ring-dot ring-dot-31",
      r32: "ring-dot ring-dot-32",
      r33: "ring-dot ring-dot-33",
      r34: "ring-dot ring-dot-34",
      r35: "ring-dot ring-dot-35",
      r36: "ring-dot ring-dot-36",
      r37: "ring-dot ring-dot-37",
      r38: "ring-dot ring-dot-38",
      r39: "ring-dot ring-dot-39",
      r40: "ring-dot ring-dot-40",
      r41: "ring-dot ring-dot-41",
      r42: "ring-dot ring-dot-42",
      r43: "ring-dot ring-dot-43",
      r44: "ring-dot ring-dot-44",
      r45: "ring-dot ring-dot-45",
      r46: "ring-dot ring-dot-46",
      r47: "ring-dot ring-dot-47",
      r48: "ring-dot ring-dot-48",
      r49: "ring-dot ring-dot-49",
      r50: "ring-dot ring-dot-50",
      r51: "ring-dot ring-dot-51",
      r52: "ring-dot ring-dot-52",
      r53: "ring-dot ring-dot-53",
      r54: "ring-dot ring-dot-54",
      r55: "ring-dot ring-dot-55",
      r56: "ring-dot ring-dot-56",
      r57: "ring-dot ring-dot-57",
      r58: "ring-dot ring-dot-58",
      r59: "ring-dot ring-dot-59",
      r60: "ring-dot ring-dot-60",
      r61: "ring-dot ring-dot-61",
      r62: "ring-dot ring-dot-62",
      r63: "ring-dot ring-dot-63",
      r64: "ring-dot ring-dot-64",
      r65: "ring-dot ring-dot-65",
      r66: "ring-dot ring-dot-66",
      r67: "ring-dot ring-dot-67",
      r68: "ring-dot ring-dot-68",
      r69: "ring-dot ring-dot-69",
      r70: "ring-dot ring-dot-70",
      r71: "ring-dot ring-dot-71",
      r72: "ring-dot ring-dot-72",
      r73: "ring-dot ring-dot-73",
      r74: "ring-dot ring-dot-74",
      r75: "ring-dot ring-dot-75",
      r76: "ring-dot ring-dot-76",
      r77: "ring-dot ring-dot-77",
      r78: "ring-dot ring-dot-78",
      r79: "ring-dot ring-dot-79",
      r80: "ring-dot ring-dot-80",
      r81: "ring-dot ring-dot-81",
      r82: "ring-dot ring-dot-82",
      r83: "ring-dot ring-dot-83",
      r84: "ring-dot ring-dot-84",
      r85: "ring-dot ring-dot-85",
      r86: "ring-dot ring-dot-86",
      r87: "ring-dot ring-dot-87",
      r88: "ring-dot ring-dot-88",
      r89: "ring-dot ring-dot-89",
      r90: "ring-dot ring-dot-90",
      r91: "ring-dot ring-dot-91",
      r92: "ring-dot ring-dot-92",
      r93: "ring-dot ring-dot-93",
      r94: "ring-dot ring-dot-94",
      r95: "ring-dot ring-dot-95"
    };
  },
  onInit() {
    this.renderPage();
    this.loadQuota();
  },
  nextPage() {
    this.page = (this.page + 1) % 4;
    this.renderPage();
  },
  loadQuota() {
    fetch.fetch({
      url: quotaConfig.apiBaseUrl + "/api/quota",
      method: "GET",
      responseType: "json",
      header: {
        Authorization: "Bearer " + quotaConfig.readToken
      },
      success: (res) => {
        if (res.code >= 200 && res.code < 300 && res.data) {
          this.quota = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
          this.renderPage();
        }
      },
      fail: () => {
        this.resetText = this.resetText.replace("已同步", "离线");
      }
    });
  },
  renderPage() {
    const quota = this.quota || mockQuota;
    const five = quota.five_hour || mockQuota.five_hour;
    const week = quota.weekly || mockQuota.weekly;
    const sub = quota.subscription || mockQuota.subscription;
    const warnings = quota.warnings || {};
    let percent = 0;
    let color = "blue";
    if (this.page === 0) {
      percent = this.percent(five.remaining, five.limit);
      color = "blue";
      this.label = "5小时额度";
      this.percentText = percent + "%";
      this.valueText = "剩余 " + five.remaining + " / " + five.limit;
      this.subtitle = "当前窗口";
      this.resetText = this.timeText(five.reset_at) + " 重置 - 已同步";
      this.alertText = warnings.five_hour_low ? "额度低" : "";
    } else if (this.page === 1) {
      percent = this.percent(week.remaining, week.limit);
      color = "purple";
      this.label = "本周额度";
      this.percentText = percent + "%";
      this.valueText = "剩余 " + week.remaining + " / " + week.limit;
      this.subtitle = "伦敦周一重置";
      this.resetText = this.dateText(week.reset_at) + " 重置";
      this.alertText = warnings.weekly_low ? "本周额度低" : "";
    } else if (this.page === 2) {
      const days = sub.days_left === null || sub.days_left === void 0 ? "--" : sub.days_left;
      percent = this.percent(days, 60);
      color = "cyan";
      this.label = "订阅到期";
      this.percentText = String(days);
      this.valueText = "天剩余";
      this.subtitle = sub.ends_at ? "订阅状态" : "未设置到期";
      this.resetText = sub.ends_at ? this.dateText(sub.ends_at) + " 到期" : "打开设置";
      this.alertText = warnings.subscription_expiring ? "即将到期" : "";
    } else {
      percent = 100;
      color = "green";
      this.label = "设置";
      this.percentText = "API";
      this.valueText = "已连接";
      this.subtitle = quotaConfig.apiBaseUrl;
      this.resetText = "点击切换";
      this.alertText = "";
    }
    this.renderRing(percent, color);
  },
  renderRing(percent, color) {
    const active = Math.round(Math.max(0, Math.min(100, percent)) / 100 * RING_TOTAL);
    for (let i = 0; i < RING_TOTAL; i++) {
      this["r" + i] = "ring-dot ring-dot-" + i + (i < active ? " ring-dot-active ring-dot-" + color : "");
    }
  },
  percent(remaining, limit) {
    if (!limit || limit <= 0 || remaining === "--") return 0;
    return Math.max(0, Math.min(100, Math.round(remaining / limit * 100)));
  },
  timeText(value) {
    if (!value) return "--:--";
    const date = new Date(value);
    return this.pad2(date.getHours()) + ":" + this.pad2(date.getMinutes());
  },
  dateText(value) {
    if (!value) return "--";
    const date = new Date(value);
    return this.pad2(date.getMonth() + 1) + "/" + this.pad2(date.getDate());
  },
  pad2(value) {
    const text = String(value);
    return text.length < 2 ? "0" + text : text;
  }
};
$app_define$("@app-component/index", [], function($app_require$2, $app_exports$, $app_module$) {
  $app_module$.exports = $app_script$1130659884.default || $app_script$1130659884;
  $app_module$.exports.style = $app_style$1130659884;
});
$app_bootstrap$("@app-component/index");
