(function () {
  "use strict";

  if (window.__ALECAFRAME_ZH_CN_RIVEN_OVERLAY__) return;
  window.__ALECAFRAME_ZH_CN_RIVEN_OVERLAY__ = true;

  // Chinese four-stat quote cards need four visible text rows. This scopes the
  // height adjustment to native similar-riven cards; the original scroll list,
  // overlay layout, and all OCR/native data paths remain unchanged.
  function installSimilarRivenFourStatStyle() {
    if (document.getElementById("alecaframe-zh-cn-riven-four-stat-style")) return;
    const style = document.createElement("style");
    style.id = "alecaframe-zh-cn-riven-four-stat-style";
    style.textContent = [
      ".rivenOverlayExternal .similarRiven { height: 128px; }",
      ".rivenOverlayExternal .similarRiven .similarBody { overflow-y: auto; overscroll-behavior: contain; }",
      ".rivenOverlayExternal .similarRiven .similarRivenAttr { white-space: normal; overflow-wrap: anywhere; line-height: 14px; min-height: 14px; }"
    ].join("\n");
    document.head.appendChild(style);
  }
  const resultKey = "__alecaframeZhCnRivenOverlayResult";
  const activeKey = "__alecaframeZhCnRivenOverlayActive";
  const chatResultKey = "__alecaframeZhCnRivenChatOverlayResult";
  const chatActiveKey = "__alecaframeZhCnRivenChatOverlayActive";
  const maxAgeMs = 5000;
  const nativeTraitIds = {
    "暴击伤害": "WeaponCritDamageMod",
    "暴击几率": "WeaponCritChanceMod",
    "暴击": "WeaponCritChanceMod",
    "伤害": "WeaponDamageAmountMod",
    "多重射击": "WeaponFireIterationsMod",
    "多重身": "WeaponFireIterationsMod",
    "弹匣容量": "WeaponClipMaxMod",
    "弹匣": "WeaponClipMaxMod",
    "穿透": "WeaponPunctureDepthMod",
    "射速": "WeaponFireRateMod",
    "触发几率": "WeaponStunChanceMod",
    "触发": "WeaponStunChanceMod",
    "飞行速度": "WeaponProjectileSpeedMod",
    "装填速度": "WeaponReloadSpeedMod",
    "攻击速度": "WeaponMeleeAttackSpeedMod",
    "范围": "WeaponMeleeRangeMod",
    "初始连击": "WeaponMeleeInitialComboMod",
    "毒素伤害": "WeaponToxinDamageMod",
    "触发时间": "WeaponProcTimeMod",
    "武器后坐力": "WeaponRecoilReductionMod",
    "后坐力": "WeaponRecoilReductionMod",
    "冲击伤害": "WeaponImpactDamageMod",
    "穿刺伤害": "WeaponArmorPiercingDamageMod",
    "切割伤害": "WeaponSlashDamageMod",
    "火焰伤害": "WeaponFireDamageMod",
    "寒冷伤害": "WeaponFreezeDamageMod",
    "冰冻伤害": "WeaponFreezeDamageMod",
    "电击伤害": "WeaponElectricityDamageMod",
    "最大弹药量": "WeaponAmmoMaxMod",
    "弹药上限": "WeaponAmmoMaxMod",
    "瞄准倍率": "WeaponZoomFovMod",
    "瞄准缩放": "WeaponZoomFovMod",
    "缩放": "WeaponZoomFovMod",
    "滑行暴击几率": "WeaponCritChanceSPMod",
    "滑行暴击": "WeaponCritChanceSPMod",
    "重击效率": "WeaponHeavyAttackEfficiencySPMod",
    "近战触发几率": "WeaponMeleeStatusChanceSPMod",
    "近战触发": "WeaponMeleeStatusChanceSPMod",
    "爆头暴击几率": "WeaponWeakpointCriticalChanceMod",
    "处决伤害": "WeaponMeleeStealthLethalMod",
    "终结伤害": "WeaponMeleeStealthLethalMod",
    "下砸伤害": "WeaponMeleeSlamDamageMod",
    "光束距离": "WeaponBeamDistanceRifleMod",
    "射线距离": "WeaponBeamDistanceRifleMod",
    "自伤减免": "WeaponResistSelfDamageMod",
    "对Grineer伤害": "WeaponFactionDamageGrineer",
    "对Corpus伤害": "WeaponFactionDamageCorpus",
    "对Infested伤害": "WeaponFactionDamageInfested"
  };

  function canonicalNativeTraitName(text) {
    const value = String(text || "").replace(/\s+/g, "");
    if (/^收起武器时弹匣每秒自动装填/.test(value)) return "收起时装填弹匣";
    if (/^在重击时的近战伤害/.test(value)) return "重击伤害";
    if (/^攻击范围/.test(value)) return "范围";
    if (/^射速\/攻击速度/.test(value)) return "射速";
    if (/^投射物速度/.test(value)) return "飞行速度";
    if (/^额外连击数几率/.test(value)) return "连击数几率";
    if (/^(?:弹药效率|弹药使用效率)/.test(value)) return "弹药效率";
    if (/^(?:(?:收起(?:武器)?时|枪套(?:时)?|枪入套(?:时)?|(?:弹匣)?收起时)(?:弹匣)?(?:自动)?(?:装填|填装)(?:弹匣)?(?:速度)?|(?:弹匣)?(?:自动)?(?:装填|填装)(?:弹匣)?(?:速度)?(?:收起(?:武器)?时|枪套(?:时)?))/.test(value)) return "收起时装填弹匣";
    if (/^(?:弱点|弱点部位|弱点攻击)伤害/.test(value)) return "弱点伤害";
    if (/^弱点暴击(?:几率)?/.test(value)) return "弱点暴击几率";
    if (/^(?:异常状态|状态|触发)伤害/.test(value)) return "状态伤害";
    if (/^重击(?:蓄力|预备|准备|起手)(?:速度|时间)/.test(value)) return "重击蓄力速度";
    if (/^(?:格挡|招架)角度/.test(value)) return "格挡角度";
    if (/^(?:下砸|猛击|震地)(?:攻击)?伤害/.test(value)) return "下砸伤害";
    if (/^(?:重击|重攻击|重击攻击)伤害/.test(value)) return "重击伤害";
    if (/^(?:毒氣|毒气)伤害/.test(value)) return "毒气伤害";
    if (/^腐蚀伤害/.test(value)) return "腐蚀伤害";
    if (/^病毒伤害/.test(value)) return "病毒伤害";
    if (/^辐射伤害/.test(value)) return "辐射伤害";
    if (/^爆炸伤害/.test(value)) return "爆炸伤害";
    if (/^磁力伤害/.test(value)) return "磁力伤害";
    if (/^弹(?:匣(?:容|容量)?|厘|便容量?)/.test(value)) return "弹匣容量";
    if (/^多重/.test(value)) return "多重射击";
    if (/^穿透$/.test(value)) return "穿透";
    if (/^暴击伤害?$/.test(value)) return "暴击伤害";
    if (/^暴击(?:几|几率|率)?$/.test(value)) return "暴击几率";
    if (/^射速(?:（.*)?$/.test(value)) return "射速";
    if (/^触发时间/.test(value)) return "触发时间";
    if (/^触发/.test(value)) return "触发几率";
    if (/^装填/.test(value)) return "装填速度";
    if (/^毒素伤害/.test(value)) return "毒素伤害";
    if (/^(?:火焰|火)伤害/.test(value)) return "火焰伤害";
    if (/^(?:寒冷|冰冻|冰)伤害/.test(value)) return "寒冷伤害";
    if (/^(?:电击|电)伤害/.test(value)) return "电击伤害";
    if (/^(?:穿刺|穿透)伤害/.test(value)) return "穿刺伤害";
    if (/^(?:切割|斩击)伤害/.test(value)) return "切割伤害";
    if (/^[入>]?冲击伤害/.test(value)) return "冲击伤害";
    if (/^(?:最大弹药量?|弹药(?:量|上限|最大值))$/.test(value)) return "最大弹药量";
    if (/^(?:瞄准倍率|瞄准缩放|缩放|变焦)/.test(value)) return "瞄准倍率";
    if (/^滑行(?:攻击)?暴击(?:几率)?/.test(value)) return "滑行暴击几率";
    if (/^重击效率/.test(value)) return "重击效率";
    if (/^近战触发(?:几率)?/.test(value)) return "近战触发几率";
    if (/^(?:爆头|头部)暴击(?:几率)?/.test(value)) return "爆头暴击几率";
    if (/^(?:处决|终结)伤害/.test(value)) return "处决伤害";
    if (/^(?:光束|射线)距离/.test(value)) return "光束距离";
    if (/^自伤减免/.test(value)) return "自伤减免";
    if (/^(?:武器)?后坐力/.test(value)) return "武器后坐力";
    if (/^对Grineer(?:的)?伤害/i.test(value)) return "对Grineer伤害";
    if (/^对Corpus(?:的)?伤害/i.test(value)) return "对Corpus伤害";
    if (/^对Infested(?:的)?伤害/i.test(value)) return "对Infested伤害";
    if (/^对(?:Orokin|奥罗金)(?:的)?伤害/i.test(value)) return "对Orokin伤害";
    if (/^对(?:Techrot|科腐者|科技细胞|科技腐化体)(?:的)?伤害/i.test(value)) return "对Techrot伤害";
    if (/^对(?:Scaldra|炽蛇军|斯卡尔德拉|斯卡尔德|斯卡尔达)(?:的)?伤害/i.test(value)) return "对Scaldra伤害";
    return value;
  }

  function normalizeEnglishTraitName(text) {
    return String(text || "").replace(/<[^>]*>/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  const nativeTraitEnglishAliases = {
    "弱点伤害": ["Weakpoint Damage", "Weak Point Damage"],
    "弱点暴击几率": ["Weakpoint Critical Chance", "Weak Point Critical Chance"],
    "弹药效率": ["Ammo Efficiency"],
    "收起时装填弹匣": ["Magazine Reload While Holstered", "Magazine Reload When Holstered"],
    "状态伤害": ["Status Damage"],
    "重击伤害": ["Heavy Attack Damage", "Melee Damage on Heavy Attack", "Melee Damage during Heavy Attack", "Melee Damage when Heavy Attacking"],
    "重击效率": ["Heavy attack eff."],
    "滑行暴击几率": ["Crit % on slide", "Critical Chance for Slide Attack"],
    "飞行速度": ["Projectile Flight Speed"],
    "连击数几率": ["Chance to get combo", "Chance for extra combo", "Additional Combo Count Chance"],
    "最大弹药量": ["Ammo Maximum", "Max Ammo"],
    "武器后坐力": ["Recoil"],
    "重击蓄力速度": ["Heavy Attack Windup Speed", "Heavy Attack Wind-Up Speed"],
    "格挡角度": ["Parry Angle"],
    "下砸伤害": ["Slam Damage", "Slam Attack Damage"],
    "毒气伤害": ["Gas Damage"],
    "腐蚀伤害": ["Corrosive Damage"],
    "病毒伤害": ["Viral Damage"],
    "辐射伤害": ["Radiation Damage"],
    "爆炸伤害": ["Blast Damage"],
    "磁力伤害": ["Magnetic Damage"],
    "对Orokin伤害": ["Damage vs Orokin", "Damage to Orokin"],
    "对Techrot伤害": ["Damage vs Techrot", "Damage to Techrot"],
    "对Scaldra伤害": ["Damage vs Scaldra", "Damage to Scaldra"]
  };

  function nativeTraitAttr(traitName, nativeAttrs) {
    if (!Array.isArray(nativeAttrs)) return null;
    const canonical = canonicalNativeTraitName(traitName);
    const staticId = nativeTraitIds[canonical];
    if (staticId) {
      const staticMatch = nativeAttrs.find(function (attr) { return attr && attr.internalName === staticId; });
      if (staticMatch) return staticMatch;
    }
    const displayName = rivenTraitNames[canonical];
    const names = (nativeTraitEnglishAliases[canonical] || []).concat(displayName ? [displayName] : []);
    const wanted = new Set(names.map(normalizeEnglishTraitName).filter(Boolean));
    if (!wanted.size) return null;
    return nativeAttrs.find(function (attr) {
      return attr && wanted.has(normalizeEnglishTraitName(attr.name));
    }) || null;
  }

  function nativeTraitId(traitName, nativeAttrs) {
    const attr = nativeTraitAttr(traitName, nativeAttrs);
    if (attr && attr.internalName) return String(attr.internalName);
    return nativeTraitIds[canonicalNativeTraitName(traitName)] || "";
  }

  function buildNativeFinderAttrs(cards, nativeAttrs) {
    const allowed = new Set((nativeAttrs || []).map(function (attr) { return String(attr && attr.internalName || ""); }));
    const observed = [];
    (cards || []).forEach(function (card) {
      (card && card.traits || []).forEach(function (trait) {
        if (!trait || (trait.sign !== "+" && trait.sign !== "-")) return;
        const traitId = nativeTraitId(trait.text, nativeAttrs);
        if (!traitId || !allowed.has(traitId)) return;
        observed.push({ positive: trait.sign === "+", selectedAttrUID: traitId, required: false });
      });
    });
    const seen = Object.create(null);
    const positive = observed.filter(function (attr) {
      if (!attr.positive || seen["+" + attr.selectedAttrUID]) return false;
      seen["+" + attr.selectedAttrUID] = true;
      return true;
    }).slice(0, 3);
    const negative = observed.filter(function (attr) {
      if (attr.positive || seen["-" + attr.selectedAttrUID]) return false;
      seen["-" + attr.selectedAttrUID] = true;
      return true;
    }).slice(0, 1);
    while (positive.length < 3) positive.push({ positive: true, selectedAttrUID: "", required: false });
    while (negative.length < 1) negative.push({ positive: false, selectedAttrUID: "", required: false });
    return positive.concat(negative);
  }

  // Only the two visible cards and the current weapon need native data.
  // An earlier lookup can finish after the next roll or a window close.
  const nativeCardCache = new Map();
  let activeWeapon = null;
  const nativeTimeoutMs = 15000;

  function clearNativeLookups() {
    nativeCardCache.clear();
    activeWeapon = null;
  }

  function parseNativeJson(data) {
    try { return data ? JSON.parse(data) : null; } catch (error) { return null; }
  }

  function cardVisualIdentity(card) {
    const traits = (card && card.traits || []).filter(displayableTrait).map(function (trait) {
      return [trait.sign, trait.value, trait.unit, canonicalNativeTraitName(trait.text)].join(":");
    }).sort().join("|");
    return [String(card && (card.weaponNameEnglishCandidate || card.weaponNameChinese) || "").toLowerCase(),
      String(card && (card.rivenSurname || card.rivenName) || "").toLowerCase(), card?.rank, traits].join("::");
  }

  function finderFilters() {
    return { minPrice: 0, maxPrice: 10000000, minSimilarity: 0, minRerolls: 0, maxRerolls: 10000000, negativeRequired: false };
  }

  function invokeNativeFinder(nativePlugin, nativeWeaponId, card, history, done) {
    const attrsToSelect = buildNativeFinderAttrs([card], history.attrs);
    let attrs = null, similarRivens = null, pending = 2;
    const complete = function () {
      if (--pending !== 0) return;
      done({ attrs: Array.isArray(attrs) ? attrs : [], similarRivens: Array.isArray(similarRivens) ? similarRivens : [] });
    };
    try {
      nativePlugin.FinderRivenAttrsJustChanged(nativeWeaponId, JSON.stringify(attrsToSelect), JSON.stringify(finderFilters()), function (success, data) {
        attrs = success ? parseNativeJson(data) : [];
        complete();
      }, function (success, data) {
        similarRivens = success ? parseNativeJson(data) : [];
        complete();
      });
    } catch (error) { done({ attrs: [], similarRivens: [] }); }
  }

  function cachedNativeForCard(card) {
    return nativeCardCache.get(cardVisualIdentity(card))?.native || null;
  }

  function currentCardDataByKey(key) {
    const app = window.rivenOverlayApp;
    if (!app || !app.data) return [];
    return [app.data.rivenLeft, app.data.rivenRight].filter(function (side) {
      return side && side.data && side.data.__zhNativeKey === key;
    });
  }

  function requestNativeCardData(nativePlugin, weapon, card) {
    const key = cardVisualIdentity(card);
    const existing = nativeCardCache.get(key);
    if (existing && (existing.native || Date.now() - existing.requestedAt < nativeTimeoutMs)) return;
    const record = { requestedAt: Date.now(), native: null };
    nativeCardCache.set(key, record);
    invokeNativeFinder(nativePlugin, weapon.nativeWeaponId, card, weapon.history, function (finder) {
      if (activeWeapon !== weapon || nativeCardCache.get(key) !== record) return;
      record.native = {
        attrs: finder.attrs, similarRivens: finder.similarRivens,
        history: weapon.history, goodRollData: weapon.history.goodRollData
      };
      currentCardDataByKey(key).forEach(function (side) {
        const payload = nativePayloadCard(card, key, record.native);
        Object.keys(payload).forEach(function (field) { side.data[field] = payload[field]; });
      });
    });
  }

  function refreshNativeCardData(payload) {
    const parsed = payload && payload.parsed || {};
    const cards = Array.isArray(parsed.cards) ? parsed.cards.filter(function (card) {
      return card && card.rivenSurname && Array.isArray(card.traits) && card.traits.some(displayableTrait);
    }).slice(0, 2) : [];
    const weaponName = String(cards[0]?.weaponNameEnglishCandidate || parsed.weaponNameEnglishCandidate || "").trim();
    if (!weaponName || !cards.length) return clearNativeLookups();
    const nativePlugin = window.plugin && typeof window.plugin.get === "function" ? window.plugin.get() : null;
    if (!nativePlugin || typeof nativePlugin.GetRivenWeapons !== "function" || typeof nativePlugin.GetRivenHistoryData !== "function" || typeof nativePlugin.FinderRivenAttrsJustChanged !== "function") return;
    const subscription = typeof window.getSubscriptionStatus === "function" ? String(window.getSubscriptionStatus() || "None") : "None";
    const normalized = weaponName.toLowerCase();
    if (activeWeapon && (activeWeapon.name !== normalized || activeWeapon.subscription !== subscription ||
        (!activeWeapon.history && Date.now() - activeWeapon.requestedAt >= nativeTimeoutMs))) clearNativeLookups();
    const keep = new Set(cards.map(cardVisualIdentity));
    for (const key of nativeCardCache.keys()) if (!keep.has(key)) nativeCardCache.delete(key);

    function start(weapon) {
      weapon.cards.forEach(card => requestNativeCardData(nativePlugin, weapon, card));
    }
    if (activeWeapon) {
      activeWeapon.cards = cards;
      if (activeWeapon.history) start(activeWeapon);
      return;
    }

    const weapon = { name: normalized, subscription, cards, requestedAt: Date.now() };
    activeWeapon = weapon;
    try {
      nativePlugin.GetRivenWeapons(weaponName, function (searchSuccess, searchData) {
        if (activeWeapon !== weapon) return;
        const matches = searchSuccess ? parseNativeJson(searchData) : null;
        const match = Array.isArray(matches) && matches.find(function (item) {
          return String(item && item.name || "").toLowerCase() === normalized;
        });
        weapon.nativeWeaponId = String(match?.uniqueID || "").trim();
        if (!weapon.nativeWeaponId) return clearNativeLookups();
        try {
          nativePlugin.GetRivenHistoryData(weapon.nativeWeaponId, subscription, function (success, data) {
            if (activeWeapon !== weapon) return;
            const history = success ? parseNativeJson(data) : null;
            if (!Array.isArray(history?.attrs)) return clearNativeLookups();
            // Price history can dominate the native response. Grading only
            // needs the stat names and the good-roll definitions.
            weapon.history = {
              attrs: history.attrs.filter(Boolean).map(({ name, internalName }) => ({ name, internalName })),
              goodRollData: history.goodRollData || { goodAttrs: [], acceptedBadAttrs: [] }
            };
            start(weapon);
          });
        } catch { if (activeWeapon === weapon) clearNativeLookups(); }
      });
    } catch { if (activeWeapon === weapon) clearNativeLookups(); }
  }

  function readPayload() {
    try {
      // background.html and rivenOverlay.html do not share localStorage.
      // Overwolf exposes the background/main page directly to declared windows.
      const main = window.overwolf && overwolf.windows && typeof overwolf.windows.getMainWindow === "function"
        ? overwolf.windows.getMainWindow() : null;
      const payload = main && main.__ALECAFRAME_ZH_CN_RIVEN_RESULT__;
      const activeAt = Number(main && main.__ALECAFRAME_ZH_CN_RIVEN_ACTIVE_AT__ || 0);
      if (payload && activeAt && Date.now() - activeAt <= maxAgeMs && payload.parsed && payload.parsed.success) {
        return payload;
      }
      // Fallback for a future same-origin Overwolf storage implementation.
      const raw = localStorage.getItem(resultKey);
      const localActiveAt = Number(localStorage.getItem(activeKey) || 0);
      if (!raw || !localActiveAt || Date.now() - localActiveAt > maxAgeMs) return null;
      const localPayload = JSON.parse(raw);
      return localPayload && localPayload.parsed && localPayload.parsed.success ? localPayload : null;
    } catch (error) {
      return null;
    }
  }

  const rivenTraitNames = {
    "暴击伤害": "Critical Damage",
    "暴击几率": "Critical Chance",
    "暴击": "Critical Chance",
    "伤害": "Damage",
    "多重射击": "Multishot",
    "多重身": "Multishot",
    "弹匣容量": "Magazine Capacity",
    "弹匣": "Magazine Capacity",
    "穿透": "Punch Through",
    "射速": "Fire Rate",
    "触发几率": "Status Chance",
    "触发": "Status Chance",
    "范围": "Range",
    "飞行速度": "Projectile Speed",
    "装填速度": "Reload Speed",
    "攻击速度": "Attack Speed",
    "初始连击": "Initial Combo",
    "毒素伤害": "Toxin",
    "冲击伤害": "Impact",
    "穿刺伤害": "Puncture",
    "切割伤害": "Slash",
    "火焰伤害": "Heat",
    "寒冷伤害": "Cold",
    "冰冻伤害": "Cold",
    "电击伤害": "Electricity",
    "弱点伤害": "Weakpoint Damage",
    "弱点暴击几率": "Weakpoint Critical Chance",
    "弹药效率": "Ammo Efficiency",
    "收起时装填弹匣": "Magazine Reload While Holstered",
    "状态伤害": "Status Damage",
    "重击伤害": "Heavy Attack Damage",
    "重击蓄力速度": "Heavy Attack Windup Speed",
    "格挡角度": "Parry Angle",
    "震地伤害": "Slam Damage",
    "毒气伤害": "Gas Damage",
    "腐蚀伤害": "Corrosive Damage",
    "病毒伤害": "Viral Damage",
    "辐射伤害": "Radiation Damage",
    "爆炸伤害": "Blast Damage",
    "磁力伤害": "Magnetic Damage",
    "对Orokin伤害": "Damage vs Orokin",
    "对Techrot伤害": "Damage vs Techrot",
    "对Scaldra伤害": "Damage vs Scaldra",
    "最大弹药量": "Maximum Ammo",
    "弹药上限": "Maximum Ammo",
    "瞄准倍率": "Zoom",
    "瞄准缩放": "Zoom",
    "缩放": "Zoom",
    "滑行暴击几率": "Slide Critical Chance",
    "滑行暴击": "Slide Critical Chance",
    "重击效率": "Heavy Attack Efficiency",
    "近战触发几率": "Melee Status Chance",
    "近战触发": "Melee Status Chance",
    "爆头暴击几率": "Headshot Critical Chance",
    "处决伤害": "Finisher Damage",
    "终结伤害": "Finisher Damage",
    "光束距离": "Beam Length",
    "射线距离": "Beam Length",
    "自伤减免": "Self Damage Reduction",
    "触发时间": "Status Duration",
    "武器后坐力": "Weapon Recoil",
    "连击持续时间": "Combo Duration",
    "连击数几率": "Combo Count Chance",
    "对Grineer伤害": "Damage vs Grineer",
    "对Corpus伤害": "Damage vs Corpus",
    "对Infested伤害": "Damage vs Infested"
  };

  function canonicalDisplayTraitName(text) {
    const canonical = canonicalNativeTraitName(text);
    return canonical === "下砸伤害" ? "震地伤害" : canonical;
  }

  function readChatPayload() {
    try {
      const main = window.overwolf && overwolf.windows && typeof overwolf.windows.getMainWindow === "function"
        ? overwolf.windows.getMainWindow() : null;
      const payload = main && main.__ALECAFRAME_ZH_CN_RIVEN_CHAT_RESULT__;
      const activeAt = Number(main && main.__ALECAFRAME_ZH_CN_RIVEN_CHAT_ACTIVE_AT__ || 0);
      if (payload && activeAt && Date.now() - activeAt <= 11000 && payload.parsed && payload.parsed.success) return payload;
      const raw = localStorage.getItem(chatResultKey);
      const localActiveAt = Number(localStorage.getItem(chatActiveKey) || 0);
      if (!raw || !localActiveAt || Date.now() - localActiveAt > 11000) return null;
      const localPayload = JSON.parse(raw);
      return localPayload && localPayload.parsed && localPayload.parsed.success ? localPayload : null;
    } catch (error) { return null; }
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  function nativeDescription(trait) {
    const sign = trait && trait.sign ? trait.sign : "";
    const value = trait && typeof trait.value === "number" ? trait.value : "?";
    const unit = trait && trait.unit || "";
    const text = trait && trait.text || "未知词条";
    const faction = { "对Orokin伤害": "对奥罗金的伤害", "对Techrot伤害": "对科腐者的伤害",
      "对Scaldra伤害": "对炽蛇军的伤害" }[text] || text;
    return escapeHtml((unit === "x" ? "×" + value : sign + value + unit) + " " + faction);
  }

  // Defense in depth: render only a signed Chinese stat that has a known
  // native riven attribute. This still excludes rank/polarity noise such as
  // `18V`, while allowing valid non-percent stats such as 穿透 (Punch Through).
  function displayableTrait(trait) {
    return trait && typeof trait.text === "string" &&
      /[\u4e00-\u9fff]/.test(trait.text) &&
      typeof trait.value === "number" && Number.isFinite(trait.value) &&
      (trait.sign === "+" || trait.sign === "-") &&
      (!!nativeTraitIds[canonicalNativeTraitName(trait.text)] ||
        !!rivenTraitNames[canonicalNativeTraitName(trait.text)]);
  }

  // This is a direct port of RivenExplorerHelper.GetRivenGradeFromRAWAttrList
  // from AlecaFrameClientLib.  The native method grades a trait from the
  // per-weapon good-roll list, not from its rolled numeric value.  The history
  // endpoint exposes the same goodRollData under the currently logged-in
  // AlecaFrame session, so no guessed thresholds are involved here.
  function englishAttrToNativeId(history) {
    const result = Object.create(null);
    (history && history.attrs || []).forEach(function (attr) {
      const english = String(attr && attr.name || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().toLowerCase();
      const id = String(attr && attr.internalName || "");
      if (english && id) result[english] = id;
    });
    return result;
  }

  function nativeGradeSets(history) {
    const lookup = englishAttrToNativeId(history);
    const goodRollData = history && history.goodRollData || {};
    const goodRolls = Array.isArray(goodRollData.goodAttrs) ? goodRollData.goodAttrs : [];
    const acceptedBad = new Set((goodRollData.acceptedBadAttrs || []).map(function (attr) {
      return lookup[String(attr && attr.text || "").replace(/\s+/g, " ").trim().toLowerCase()] || "";
    }).filter(Boolean));
    const rolls = goodRolls.map(function (roll) {
      const ids = function (items) {
        return new Set((items || []).map(function (attr) {
          return lookup[String(attr && attr.text || "").replace(/\s+/g, " ").trim().toLowerCase()] || "";
        }).filter(Boolean));
      };
      return { mandatory: ids(roll && roll.mandatory), optional: ids(roll && roll.optional) };
    });
    return { rolls: rolls, acceptedBad: acceptedBad };
  }

  function exactNativeGrades(card, history) {
    const sets = nativeGradeSets(history);
    const positiveIds = [];
    const negativeIds = [];
    (card && card.traits || []).filter(displayableTrait).forEach(function (trait) {
      const id = nativeTraitId(trait.text, history && history.attrs);
      if (!id) return;
      if (trait.sign === "+") positiveIds.push(id);
      else if (trait.sign === "-") negativeIds.push(id);
    });

    const positiveGrades = positiveIds.map(function (id) {
      if (sets.rolls.some(function (roll) { return roll.mandatory.has(id); })) return "Decisive";
      if (sets.rolls.some(function (roll) { return roll.optional.has(id); })) return "Good";
      return "NotHelping";
    });
    const negativeGrades = negativeIds.map(function (id) {
      if (sets.acceptedBad.has(id)) return "Good";
      if (sets.rolls.some(function (roll) { return roll.mandatory.has(id) || roll.optional.has(id); })) return "Bad";
      return "NotHelping";
    });

    // Native enum values: Decisive=0, Good=1, NotHelping=2, Bad=3.
    const decisiveOrGood = positiveGrades.filter(function (grade) { return grade === "Decisive" || grade === "Good"; }).length;
    const hasCompleteGoodRoll = sets.rolls.some(function (roll) {
      const mandatoryOk = Array.from(roll.mandatory).every(function (id) { return positiveIds.indexOf(id) >= 0; });
      const optionalCount = Array.from(roll.optional).filter(function (id) { return positiveIds.indexOf(id) >= 0; }).length;
      // Native IL uses `mandatory.All(...)` (Boolean, therefore 1) plus the
      // number of matching optional traits; its remote roll schema has one
      // mandatory trait per good-roll alternative.
      return mandatoryOk && (1 + optionalCount === positiveIds.length);
    });
    const hasBadNegative = negativeGrades.some(function (grade) { return grade === "Bad"; });
    const hasNotHelpingNegative = negativeGrades.some(function (grade) { return grade === "NotHelping"; });
    const allNegativesAccepted = negativeGrades.every(function (grade) { return grade === "Good"; });
    let grade;
    // The decision tree below mirrors the native IL branches precisely.
    if (hasBadNegative) {
      grade = (hasCompleteGoodRoll && decisiveOrGood >= 2) || decisiveOrGood >= 3 ? "HasPotential" : "Bad";
    } else if (hasNotHelpingNegative) {
      grade = hasCompleteGoodRoll || decisiveOrGood >= 2 ? "Good" : decisiveOrGood >= 1 ? "HasPotential" : "Bad";
    } else {
      grade = decisiveOrGood >= 2
        ? (hasCompleteGoodRoll && allNegativesAccepted ? "Perfect" : "Good")
        : decisiveOrGood >= 1 ? "HasPotential" : "Bad";
    }
    return { grade: grade, positive: positiveGrades, negative: negativeGrades };
  }

  function nativePayloadCard(card, nativeKey, native) {
    const positive = [];
    const negative = [];
    const seen = Object.create(null);
    const exactGrades = exactNativeGrades(card, native && native.history);
    let positiveIndex = 0;
    let negativeIndex = 0;
    (card.traits || []).filter(displayableTrait).forEach(function (trait) {
      // Native Vue renders exactly what is supplied. De-duplicate here as a
      // final boundary in case an older bridge instance briefly publishes the
      // same trait more than once while its stable cache is warming up.
      const normalizedTrait = Object.assign({}, trait, { text: canonicalDisplayTraitName(trait.text) });
      // A stable OCR cache may contain both a clipped observation (暴击) and
      // its complete observation (暴击几率).  The canonical text is the
      // de-duplication identity; same stat/value/sign must render once.
      const key = [normalizedTrait.sign, normalizedTrait.value, normalizedTrait.unit, normalizedTrait.text].join("|");
      if (seen[key]) return;
      seen[key] = true;
      const isNegative = normalizedTrait.sign === "-";
      const target = isNegative ? negative : positive;
      target.push({
        description: nativeDescription(normalizedTrait),
        grade: nativeRangeLabel(normalizedTrait, native && native.attrs),
        rollGrade: isNegative ? (exactGrades.negative[negativeIndex++] || "NotHelping") : (exactGrades.positive[positiveIndex++] || "NotHelping"),
        rawRandomValue: nativeRangeProgress(normalizedTrait, native && native.attrs),
        traitNameEnglish: rivenTraitNames[normalizedTrait.text] || normalizedTrait.text || "Unknown"
      });
    });
    const rank = Number.isFinite(card.rank) ? Math.max(0, Math.min(10, card.rank)) : 8;
    return {
      weaponName: card.weaponNameChinese || "未识别武器",
      name: card.rivenSurname || (card.rivenName || "").replace(card.weaponNameChinese || "", "") || "未识别裂罅",
      grade: exactGrades.grade,
      __zhNativeKey: nativeKey || cardVisualIdentity(card),
      statsPerWeapon: [{ byLevel: Array.from({ length: 11 }, function () {
        return { positiveTraits: positive, negativeTraits: negative };
      }) }],
      currentImprovementLevel: rank,
      similarRivens: native && Array.isArray(native.similarRivens) ? native.similarRivens : [],
      goodRollData: native && native.goodRollData ? native.goodRollData : { goodAttrs: [], acceptedBadAttrs: [] }
    };
  }

  function nativeRangeAttr(trait, attrs) {
    return nativeTraitAttr(trait && trait.text, attrs);
  }

  function nativeRangeLabel(trait, attrs) {
    const attr = nativeRangeAttr(trait, attrs);
    if (!attr || !Number.isFinite(attr.min) || !Number.isFinite(attr.max)) return "";
    const unit = attr.isPercentage ? "%" : (trait && trait.unit === "x" ? "x" : "");
    return "区间 " + attr.min + "–" + attr.max + unit;
  }

  function nativeRangeProgress(trait, attrs) {
    const attr = nativeRangeAttr(trait, attrs);
    if (!attr || !Number.isFinite(trait && trait.value) || !Number.isFinite(attr.min) || !Number.isFinite(attr.max)) return 0;
    const low = Math.min(Math.abs(attr.min), Math.abs(attr.max));
    const high = Math.max(Math.abs(attr.min), Math.abs(attr.max));
    if (high <= low) return 0;
    return Math.max(0, Math.min(1, (Math.abs(trait.value) - low) / (high - low)));
  }

  function makeNativeOverlayData(payload) {
    const parsed = payload.parsed || {};
    const observed = Array.isArray(parsed.cards) ? parsed.cards : [];
    // cardIndex is screen order from OCR title geometry, not a selected-card
    // index. Keep native rivenLeft/rivenRight pinned to the same game sides.
    const cards = observed.slice().sort(function (left, right) {
      return Number(left.cardIndex) - Number(right.cardIndex);
    });
    const left = cards[0] || null;
    const right = cards[1] || null;
    const sameIdentity = left && right && String(left.rivenSurname || left.rivenName || "").toLowerCase() ===
      String(right.rivenSurname || right.rivenName || "").toLowerCase();
    const isChatLink = payload && payload.kind === "chat-link";
    const completePair = !!left && !!right && !sameIdentity;
    return {
      enabled: true,
      rivenLeft: { show: isChatLink || completePair, loading: false, errorHappened: false, data: nativePayloadCard(left || {}, left && cardVisualIdentity(left), left && cachedNativeForCard(left)) },
      rivenRight: { show: completePair, loading: false, errorHappened: false, data: nativePayloadCard(right || {}, right && cardVisualIdentity(right), right && cachedNativeForCard(right)) }
    };
  }

  function renderNativeApp(payload) {
    const app = window.rivenOverlayApp;
    if (!app || !payload) return false;
    installSimilarRivenFourStatStyle();
    const data = makeNativeOverlayData(payload);
    app.data = data;
    app.selectedModLevel = Math.max(
      data.rivenLeft.data.currentImprovementLevel || 0,
      data.rivenRight.data.currentImprovementLevel || 0
    );
    app.selectedWeaponIndex = 0;
    app.leftShown = !!data.rivenLeft.show;
    app.rightShown = !!data.rivenRight.show;
    refreshNativeCardData(payload);
    return true;
  }

  function hideNativeApp() {
    const app = window.rivenOverlayApp;
    if (!app || !app.data) return;
    for (const side of [app.data.rivenLeft, app.data.rivenRight]) {
      if (!side?.data?.__zhNativeKey) continue;
      side.show = false;
      side.data.similarRivens = [];
    }
  }

  function activateNativeOverlay() {
    const app = window.rivenOverlayApp;
    if (!app) return;
    const nativeRefresh = typeof app.refresh === "function" ? app.refresh : null;
    if (!app.__alecaframeZhCnNativeRefresh) {
      app.__alecaframeZhCnNativeRefresh = nativeRefresh;
      app.refresh = function () {
        const payload = readPayload() || readChatPayload();
        if (payload) return renderNativeApp(payload);
        // Never permit a late original OCR call to replace the fresh Chinese
        // result with partial or duplicated raw traits.
        if (lastPayloadAt && Date.now() - lastPayloadAt <= maxAgeMs) return;
        if (typeof app.__alecaframeZhCnNativeRefresh === "function") {
          return app.__alecaframeZhCnNativeRefresh.apply(app, arguments);
        }
      };
    }
  }
  const nativeCloseNow = typeof window.closeNow === "function" ? window.closeNow : null;
  window.closeNow = function () {
    const payload = readPayload() || readChatPayload();
    if (payload) {
      renderNativeApp(payload);
      return;
    }
    if (nativeCloseNow) nativeCloseNow();
  };

  let lastPayloadAt = 0;
  let lastRenderedPayloadAt = 0;
  function refreshNativeLayout() {
    activateNativeOverlay();
    const payload = readPayload() || readChatPayload();
    if (payload) {
      lastPayloadAt = payload.updatedAt || Date.now();
      // The bridge is polled more often than OCR publishes. Re-applying an
      // identical payload continuously races Vue's un-keyed trait rows and is
      // the source of the intermittent duplicate on the right card.
      if (lastPayloadAt !== lastRenderedPayloadAt) {
        lastRenderedPayloadAt = lastPayloadAt;
        renderNativeApp(payload);
      }
      return true;
    }
    if (lastPayloadAt && Date.now() - lastPayloadAt > maxAgeMs) {
      clearNativeLookups();
      hideNativeApp();
      lastPayloadAt = 0;
      lastRenderedPayloadAt = 0;
    }
    return false;
  }

  refreshNativeLayout();
  setInterval(refreshNativeLayout, 350);
})();

