let $style$1901666630 = {
  "@info": {
    "styleObjectId": 1901666630
  }
};
const $app_style$1901666630 = $style$1901666630;
const quotaConfig = {
  apiBaseUrl: "http://192.168.1.14:3000",
  readToken: "dev-read"
};
const fetch = $app_require$("@app-module/system.fetch");
const router = $app_require$("@app-module/system.router");
const RING_TOTAL = 24;
const $app_script$1901666630 = {
  data: function dataFun() {
    return {
      fivePercentText: "--%",
      fiveRemainText: "5小时 -- / --",
      weekText: "本周 -- / --",
      f0: "ring-dot outer-dot outer-dot-0",
      f1: "ring-dot outer-dot outer-dot-1",
      f2: "ring-dot outer-dot outer-dot-2",
      f3: "ring-dot outer-dot outer-dot-3",
      f4: "ring-dot outer-dot outer-dot-4",
      f5: "ring-dot outer-dot outer-dot-5",
      f6: "ring-dot outer-dot outer-dot-6",
      f7: "ring-dot outer-dot outer-dot-7",
      f8: "ring-dot outer-dot outer-dot-8",
      f9: "ring-dot outer-dot outer-dot-9",
      f10: "ring-dot outer-dot outer-dot-10",
      f11: "ring-dot outer-dot outer-dot-11",
      f12: "ring-dot outer-dot outer-dot-12",
      f13: "ring-dot outer-dot outer-dot-13",
      f14: "ring-dot outer-dot outer-dot-14",
      f15: "ring-dot outer-dot outer-dot-15",
      f16: "ring-dot outer-dot outer-dot-16",
      f17: "ring-dot outer-dot outer-dot-17",
      f18: "ring-dot outer-dot outer-dot-18",
      f19: "ring-dot outer-dot outer-dot-19",
      f20: "ring-dot outer-dot outer-dot-20",
      f21: "ring-dot outer-dot outer-dot-21",
      f22: "ring-dot outer-dot outer-dot-22",
      f23: "ring-dot outer-dot outer-dot-23",
      w0: "ring-dot inner-dot inner-dot-0",
      w1: "ring-dot inner-dot inner-dot-1",
      w2: "ring-dot inner-dot inner-dot-2",
      w3: "ring-dot inner-dot inner-dot-3",
      w4: "ring-dot inner-dot inner-dot-4",
      w5: "ring-dot inner-dot inner-dot-5",
      w6: "ring-dot inner-dot inner-dot-6",
      w7: "ring-dot inner-dot inner-dot-7",
      w8: "ring-dot inner-dot inner-dot-8",
      w9: "ring-dot inner-dot inner-dot-9",
      w10: "ring-dot inner-dot inner-dot-10",
      w11: "ring-dot inner-dot inner-dot-11",
      w12: "ring-dot inner-dot inner-dot-12",
      w13: "ring-dot inner-dot inner-dot-13",
      w14: "ring-dot inner-dot inner-dot-14",
      w15: "ring-dot inner-dot inner-dot-15",
      w16: "ring-dot inner-dot inner-dot-16",
      w17: "ring-dot inner-dot inner-dot-17",
      w18: "ring-dot inner-dot inner-dot-18",
      w19: "ring-dot inner-dot inner-dot-19",
      w20: "ring-dot inner-dot inner-dot-20",
      w21: "ring-dot inner-dot inner-dot-21",
      w22: "ring-dot inner-dot inner-dot-22",
      w23: "ring-dot inner-dot inner-dot-23"
    };
  },
  onInit() {
    this.loadQuota();
  },
  onShow() {
    this.loadQuota();
  },
  openApp() {
    router.push({
      uri: "/pages/QuotaWatch"
    });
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
          const data = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
          this.applyQuota(data);
        }
      }
    });
  },
  applyQuota(data) {
    const five = data.five_hour || {};
    const week = data.weekly || {};
    const fiveUsed = this.safeNumber(five.used);
    const weekUsed = this.safeNumber(week.used);
    const fiveRemaining = this.safeNumber(five.remaining);
    const weekRemaining = this.safeNumber(week.remaining);
    const fiveLimit = this.safeNumber(five.limit) || 100;
    const weekLimit = this.safeNumber(week.limit) || 100;
    const fivePercent = this.percent(fiveUsed, fiveLimit);
    const weekPercent = this.percent(weekUsed, weekLimit);
    this.fivePercentText = fivePercent + "%";
    this.fiveRemainText = "剩余 " + fiveRemaining + " / " + fiveLimit;
    this.weekText = "本周 " + weekRemaining + " / " + weekLimit;
    this.applyRing("f", "outer-dot", "five-active", fivePercent);
    this.applyRing("w", "inner-dot", "week-active", weekPercent);
  },
  applyRing(prefix, baseClass, activeClass, percent) {
    const activeCount = Math.round(this.clamp(percent) / 100 * RING_TOTAL);
    for (let i = 0; i < RING_TOTAL; i++) {
      this[prefix + i] = "ring-dot " + baseClass + " " + baseClass + "-" + i + (i < activeCount ? " " + activeClass : "");
    }
  },
  percent(used, limit) {
    if (!limit) return 0;
    return this.clamp(Math.round(used / limit * 100));
  },
  clamp(value) {
    if (value < 0) return 0;
    if (value > 100) return 100;
    return value;
  },
  safeNumber(value) {
    return typeof value === "number" ? value : 0;
  }
};
$app_define$("@app-component/index", [], function($app_require$2, $app_exports$, $app_module$) {
  $app_module$.exports = $app_script$1901666630.default || $app_script$1901666630;
  $app_module$.exports.style = $app_style$1901666630;
});
$app_bootstrap$("@app-component/index");
