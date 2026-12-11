// ── js/screens/settings.js ────────────────────────────────────────────────────
window.APP = window.APP || {};
const { createElement: h, useState } = React;
const { Btn, Card, Input, PillToggle, SectionHeader } = window.APP;
const { fmt$, generateHouseholdId } = window.APP.utils;
const { MEAL_TYPES, MEAL_ICONS, PROTEINS, APPLIANCES } = window.APP;

// ── SettingsScreen ────────────────────────────────────────────────────────────
window.APP.SettingsScreen = function({ settings, saveSettings, myAppliances, setMyAppliances, costTotal, requestPin, showBanner, recipes, setRecipes, addCost, receiptMatches, setReceiptMatches, ingredients, hsaItems, setHsaItems }) {
  const [form,       setForm]       = useState({ ingredientAliases: window.APP.DEFAULT_SETTINGS.ingredientAliases, ...settings });
  const [saved,      setSaved]      = useState(false);
  const [newPin1,    setNewPin1]    = useState("");
  const [newPin2,    setNewPin2]    = useState("");
  const [pinMsg,     setPinMsg]     = useState("");
  const [hhLoading,  setHhLoading]  = useState(false);
  const [hhMsg,      setHhMsg]      = useState("");
  const [joinId,     setJoinId]     = useState("");
  const [joinPin,    setJoinPin]    = useState("");
  const [joinMsg,    setJoinMsg]    = useState("");
  const [newKeyword, setNewKeyword] = useState("");
  const [tagAuditInput, setTagAuditInput] = useState("");
  const [auditingTag,   setAuditingTag]   = useState(null);
  const [votersStr,     setVotersStr]     = useState(window.APP.voting.votersFrom(settings).join(", "));

  const allTags = [...new Set((recipes || []).flatMap(r => r.tags || []))].sort();

  const upd = (k, v) => setForm(f => ({ ...f, [k]: v }));

  // People/days stay as typed (so the box can be cleared) and are clamped on save
  const clampInt = (v, min, max, fallback) => { const n = parseInt(v); return isNaN(n) ? fallback : Math.max(min, Math.min(max, n)); };
  const saveForm = f => {
    const clean = { ...f, people: clampInt(f.people, 1, 20, 2), days: clampInt(f.days, 1, 14, 7) };
    saveSettings(clean);
    setForm(cur => ({ ...cur, people: clean.people, days: clean.days }));
  };

  const toggleDefMealType = t => upd("defaultMealTypes",
    (form.defaultMealTypes || []).includes(t)
      ? form.defaultMealTypes.filter(x => x !== t)
      : [...(form.defaultMealTypes || []), t]
  );

  const toggleDefProtein = p => upd("defaultProteins",
    (form.defaultProteins || []).includes(p)
      ? form.defaultProteins.filter(x => x !== p)
      : [...(form.defaultProteins || []), p]
  );

  const toggleAppliance = a =>
    setMyAppliances(ap => ap.includes(a) ? ap.filter(x => x !== a) : [...ap, a]);

  const addKeyword = () => {
    const kw = newKeyword.trim().toLowerCase();
    if (!kw) return;
    if ((form.keywords || []).find(k => k.label === kw)) return;
    upd("keywords", [...(form.keywords || []), { label: kw, default: false }]);
    setNewKeyword("");
  };

  const removeKeyword = label =>
    upd("keywords", (form.keywords || []).filter(k => k.label !== label));

  const toggleKeywordDefault = label =>
    upd("keywords", (form.keywords || []).map(k => k.label === label ? { ...k, default: !k.default } : k));

  // ── Ingredient AKAs ───────────────────────────────────────────────────────
  const aliases     = form.ingredientAliases || [];
  const updAlias    = (i, k, v) => upd("ingredientAliases", aliases.map((a, j) => j === i ? { ...a, [k]: v } : a));
  const addAlias    = () => upd("ingredientAliases", [...aliases, { name: "", aka: "" }]);
  const removeAlias = i => upd("ingredientAliases", aliases.filter((_, j) => j !== i));

  // Weight of one cup / item / can, per ingredient — lets those convert to oz/lb/g (see utils.gramsPer)
  const weights      = form.weightPerCup || [];
  const updWeight    = (i, k, v) => upd("weightPerCup", weights.map((w, j) => j === i ? { ...w, [k]: v } : w));
  const addWeight    = () => upd("weightPerCup", [...weights, { name: "", per: "cup", amount: "", unit: "g" }]);
  const removeWeight = i => upd("weightPerCup", weights.filter((_, j) => j !== i));
  const [weightCheck, setWeightCheck] = useState("");

  // ── Export recipes to CSV ─────────────────────────────────────────────────
  const csvFileName = () => `recipes-${new Date().toLocaleDateString("en-CA")}.csv`;
  const csvBlob     = () => new Blob([window.APP.utils.recipesToCsv(recipes || [])], { type: "text/csv;charset=utf-8" });
  const canShareFiles = typeof navigator !== "undefined" && !!navigator.canShare &&
    navigator.canShare({ files: [new File([""], "test.csv", { type: "text/csv" })] });
  const downloadRecipesCsv = () => {
    const url = URL.createObjectURL(csvBlob());
    const a = document.createElement("a");
    a.href = url; a.download = csvFileName();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showBanner("✓ Recipes exported", "success");
  };
  // Opens the phone's share sheet (Mail, Messages, Files…) with the CSV attached
  const shareRecipesCsv = async () => {
    const file = new File([csvBlob()], csvFileName(), { type: "text/csv" });
    try {
      await navigator.share({ files: [file], title: "My Recipes" });
    } catch (err) {
      if (err?.name !== "AbortError") showBanner("Couldn't open sharing — try Download CSV instead.", "error");
    }
  };

  const saveAll = () => {
    saveForm(form);
    setSaved(true);
    showBanner("✓ Settings saved", "success");
    setTimeout(() => setSaved(false), 1800);
  };

  // ── PIN change ────────────────────────────────────────────────────────────
  const handleChangePin = () => {
    if (!newPin1 || newPin1 !== newPin2) { setPinMsg("PINs don't match."); return; }
    if (newPin1.length < 4)              { setPinMsg("PIN must be at least 4 digits."); return; }
    requestPin(async () => {
      // The household's PIN lives server-side too (it's what joining checks against)
      if (form.householdId) {
        try { await window.APP.firebase.setHouseholdPin(form.householdId, newPin1); }
        catch { setPinMsg("Could not update the household PIN. Check your connection."); return; }
      }
      const updated = { ...form, pin: newPin1 };
      setForm(updated);
      saveForm(updated);
      setNewPin1(""); setNewPin2("");
      setPinMsg("✓ PIN updated!");
      setTimeout(() => setPinMsg(""), 2500);
    });
  };

  // ── Create new household ──────────────────────────────────────────────────
  const createHousehold = async () => {
    setHhLoading(true); setHhMsg("");
    try {
      const newId = window.APP.generateHouseholdId();
      await window.APP.firebase.createHousehold(newId, form.householdName || "My Household", form.pin);
      const updated = { ...form, householdId: newId };
      setForm(updated);
      saveForm(updated);
      setHhMsg(`✓ Household created! Your ID is: ${newId}`);
    } catch {
      setHhMsg("Could not create household. Check your connection.");
    }
    setHhLoading(false);
  };

  // ── Join existing household ───────────────────────────────────────────────
  const joinHousehold = async () => {
    const id = joinId.trim().toUpperCase();
    const p  = joinPin.trim();
    if (!id)  { setJoinMsg("Enter a household ID."); return; }
    if (!p)   { setJoinMsg("Enter the household PIN."); return; }

    setHhLoading(true); setJoinMsg("");
    try {
      // The PIN is checked server-side by the Firestore rules
      const ok = await window.APP.firebase.ensureMember(id, p);
      if (!ok) { setJoinMsg("Wrong household ID or PIN."); setHhLoading(false); return; }
      const updated = { ...form, householdId: id, pin: p };
      setForm(updated);
      saveForm(updated);
      setJoinMsg(`✓ Joined household ${id}`);
      setJoinId(""); setJoinPin("");
    } catch {
      setJoinMsg("Could not join household. Check your connection.");
    }
    setHhLoading(false);
  };

  // ── Leave household ───────────────────────────────────────────────────────
  const leaveHousehold = () => {
    requestPin(() => {
      window.APP.firebase.leaveHousehold(form.householdId).catch(() => {}); // best effort
      const updated = { ...form, householdId: "" };
      setForm(updated);
      saveForm(updated);
      showBanner("Left household. Data is now local only.", "success");
    });
  };

  const hasHousehold = !!form.householdId;

  // ── AI allowance (metered on the server) + Admin ──────────────────────────
  const [aiMine,  setAiMine]  = useState(null);   // { month, spent, limit, isAdmin }
  const [aiAll,   setAiAll]   = useState(null);   // admin: { defaultMonthly, households: [...] }
  const [aiEdit,  setAiEdit]  = useState(null);   // admin: { defaultMonthly: "3", overrides: { id: "5" } } as typed
  const [aiMsg,   setAiMsg]   = useState("");
  const [aiBusy,  setAiBusy]  = useState(false);
  React.useEffect(() => {
    if (!settings.householdId) return;
    window.APP.utils.aiLimits("mine").then(setAiMine).catch(() => {});
  }, [settings.householdId]);
  const loadAdmin = async () => {
    setAiBusy(true); setAiMsg("");
    try {
      const all = await window.APP.utils.aiLimits("all");
      setAiAll(all);
      setAiEdit({ defaultMonthly: String(all.defaultMonthly), overrides: Object.fromEntries(all.households.filter(x => x.override != null).map(x => [x.id, String(x.override)])) });
    } catch (e) { setAiMsg(e.message); }
    setAiBusy(false);
  };
  const saveLimits = async () => {
    const num = v => v === "" || v == null ? null : Number(v);
    const defaultMonthly = num(aiEdit.defaultMonthly);
    if (defaultMonthly == null || isNaN(defaultMonthly)) { setAiMsg("Enter a default limit."); return; }
    const overrides = {};
    for (const [id, v] of Object.entries(aiEdit.overrides)) {
      const n = num(v);
      if (n != null && isNaN(n)) { setAiMsg(`"${v}" isn't a number.`); return; }
      overrides[id] = n;
    }
    setAiBusy(true); setAiMsg("");
    try {
      await window.APP.utils.aiLimits("set", { defaultMonthly, overrides });
      await loadAdmin();
      window.APP.utils.aiLimits("mine").then(setAiMine).catch(() => {});
      setAiMsg("✓ Limits saved");
    } catch (e) { setAiMsg(e.message); setAiBusy(false); }
  };

  // ── HSA/FSA flagging (saves right away, like a switch) ────────────────────
  const setFlagHsa = on => { const updated = { ...form, flagHsa: on }; setForm(updated); saveForm(updated); };
  const recentHsa  = [...(hsaItems || [])].sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.createdAt - a.createdAt).slice(0, 8);

  // ── Render ────────────────────────────────────────────────────────────────
  return h("div", null,
    h(SectionHeader, { title: "Settings" }),

    // ── Household ─────────────────────────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif mb-12", style: { fontSize: 15 } }, "🏠 Household"),
      h(Input, { label: "Household / Family Name", value: form.householdName, onChange: v => upd("householdName", v), placeholder: "e.g. Haley's Meal Planning" }),
      h("div", { className: "flex gap-10" },
        h("div", { style: { flex: 1 } }, h(Input, { label: "Default # of People", type: "number", value: form.people, onChange: v => upd("people", v) })),
        h("div", { style: { flex: 1 } }, h(Input, { label: "Default # of Days", type: "number", value: form.days, onChange: v => upd("days", v) })),
      ),
      h(Input, { label: "Default Zip Code (price comparisons)", value: form.zipCode || "", onChange: v => upd("zipCode", v), placeholder: "e.g. 44691" }),
    ),

    // ── Firebase sync / household management ──────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif mb-12", style: { fontSize: 15 } }, "🔄 Sync & Household"),

      hasHousehold
        // ── Connected state ──────────────────────────────────────────────────
        ? h("div", null,
            h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", background: "#E8F4EC", borderRadius: 10, marginBottom: 12 } },
              h("div", null,
                h("div", { className: "accent font-bold", style: { fontSize: 14 } }, "✓ Sync active"),
                h("div", { className: "muted text-xs", style: { marginTop: 2 } }, `Household ID: ${form.householdId}`),
              ),
              h("div", { style: { fontSize: 20 } }, "☁️"),
            ),
            h("div", { className: "muted text-xs", style: { marginBottom: 12 } },
              "Everything syncs live across all devices in this household. Changes made at the same time on two devices are merged.",
            ),
            h("div", { className: "muted text-xs font-bold", style: { marginBottom: 6 } }, "Share with family:"),
            h("div", { style: { background: "#FFF8F0", border: "1.5px solid #F0E6D3", borderRadius: 8, padding: "10px 12px", fontSize: 13, fontFamily: "monospace", marginBottom: 12, wordBreak: "break-all" } },
              `ID: ${form.householdId} · PIN: ${form.pin}`,
            ),
            h("div", { className: "muted text-xs", style: { marginBottom: 12 } },
              "Give this ID and your app PIN to family members. They enter it under Settings → Join Household on their device.",
            ),
            h(Btn, { label: "Leave Household", variant: "danger", onClick: leaveHousehold, className: "btn-sm" }),
          )

        // ── Not connected state ───────────────────────────────────────────────
        : h("div", null,
            // Create new
            h("div", { className: "font-bold text-sm mb-8" }, "Create a new household"),
            h("div", { className: "muted text-xs", style: { marginBottom: 10 } },
              "Creates a new shared household in Firebase. Your grocery list, recipes, and cost log will sync to the cloud.",
            ),
            h(Btn, {
              label: hhLoading ? "Creating…" : "Create Household",
              icon: "☁️",
              onClick: createHousehold,
              disabled: hhLoading,
              style: { marginBottom: 8 },
            }),
            hhMsg && h("div", { className: hhMsg.startsWith("✓") ? "accent text-sm" : "warn text-sm", style: { marginBottom: 12 } }, hhMsg),

            h("div", { style: { borderTop: "1px solid #F0E6D3", margin: "16px 0" } }),

            // Join existing
            h("div", { className: "font-bold text-sm mb-8" }, "Join an existing household"),
            h("div", { className: "muted text-xs", style: { marginBottom: 10 } },
              "Enter a household ID and PIN shared by another household member.",
            ),
            h(Input, { label: "Household ID", value: joinId, onChange: v => setJoinId(v.toUpperCase()), placeholder: "e.g. AB12CD34" }),
            h(Input, { label: "Household PIN", type: "password", value: joinPin, onChange: setJoinPin, placeholder: "PIN" }),
            h(Btn, {
              label: hhLoading ? "Joining…" : "Join Household",
              variant: "ghost",
              onClick: joinHousehold,
              disabled: hhLoading,
            }),
            joinMsg && h("div", { className: joinMsg.startsWith("✓") ? "accent text-sm" : "warn text-sm", style: { marginTop: 8 } }, joinMsg),
          ),
    ),

    // ── HSA / FSA items from receipts ─────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif mb-12", style: { fontSize: 15 } }, "🩺 HSA / FSA Items"),
      h("label", { className: "flex-center gap-8 text-sm", style: { cursor: "pointer", marginBottom: 6 } },
        h("input", {
          type: "checkbox", checked: !!form.flagHsa, onChange: e => setFlagHsa(e.target.checked),
          style: { width: 18, height: 18, accentColor: "#2A7D4F", cursor: "pointer" },
        }),
        "Flag HSA/FSA-eligible items when scanning receipts",
      ),
      h("div", { className: "muted text-xs", style: { marginBottom: recentHsa.length ? 10 : 0 } },
        "Lists things like OTC medicine and first aid separately when you review a receipt. Uses the same scan, so it adds well under a cent per receipt. Not tax advice — check your plan."),
      recentHsa.length > 0 && h("div", null,
        h("div", { className: "muted text-xs font-bold", style: { marginBottom: 4 } }, `Saved items (${(hsaItems || []).length}) — most recent:`),
        recentHsa.map(it => h("div", { key: it.id, className: "flex-center gap-8 text-sm", style: { padding: "4px 0", borderBottom: "1px solid #F0E6D3" } },
          h("div", { style: { flex: 1, minWidth: 0 } },
            h("div", { style: { wordBreak: "break-word" } }, it.name),
            h("div", { className: "muted text-xs" }, [it.date, it.store].filter(Boolean).join(" · "))),
          h("div", { style: { flexShrink: 0 } }, fmt$(it.price)),
          h("button", {
            "aria-label": `Delete ${it.name}`,
            onClick: () => setHsaItems(list => (list || []).filter(x => x.id !== it.id)),
            style: { background: "none", border: "none", cursor: "pointer", color: "#C0392B", fontSize: 16, flexShrink: 0 },
          }, "×"),
        )),
      ),
    ),

    // ── Meal planning defaults ─────────────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif mb-12", style: { fontSize: 15 } }, "🗓 Meal Planning Defaults"),
      h("div", { style: { marginBottom: 14 } },
        h("div", { className: "form-label" }, "Default Meal Types"),
        h("div", { className: "flex gap-8" },
          MEAL_TYPES.map(t => {
            const on = (form.defaultMealTypes || []).includes(t);
            return h("button", {
              key: t, type: "button",
              className: `meal-type-btn ${on ? "active" : ""}`,
              onClick: () => toggleDefMealType(t),
            },
              h("span", { className: "meal-type-icon" }, h(window.APP.MealIcon, { type: t, size: 22 })),
              t,
            );
          }),
        ),
      ),
      h("div", null,
        h("div", { className: "form-label" }, "Default Proteins ",
          h("span", { className: "muted", style: { fontWeight: 400, fontSize: 11 } }, "(blank = any)"),
        ),
        h(PillToggle, { options: PROTEINS, selected: form.defaultProteins || [], onToggle: toggleDefProtein }),
      ),
      h("div", { style: { marginTop: 14 } },
        h(Input, {
          label: "Who votes on This Week's Picks (comma-separated)",
          value: votersStr,
          onChange: v => { setVotersStr(v); upd("voters", v.split(",").map(x => x.trim()).filter(Boolean)); },
          placeholder: "e.g. Haley, Partner",
        }),
      ),
    ),

    // ── Meal keywords ─────────────────────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif mb-4", style: { fontSize: 15 } }, "🏷 Meal Keywords"),
      h("div", { className: "muted text-sm", style: { marginBottom: 12 } }, "Keywords added to meal plan generation. Toggle ★ to include by default."),
      h("div", { className: "flex gap-8", style: { marginBottom: 12 } },
        h("input", {
          className: "form-input",
          style: { flex: 1 },
          value: newKeyword,
          onChange: e => setNewKeyword(e.target.value),
          onKeyDown: e => e.key === "Enter" && addKeyword(),
          placeholder: "e.g. healthy, low carb, quick…",
        }),
        h(Btn, { label: "Add", variant: "ghost", onClick: addKeyword }),
      ),
      (form.keywords || []).length === 0 && h("div", { className: "muted text-sm italic" }, "No keywords yet."),
      h("div", { className: "flex wrap gap-8" },
        (form.keywords || []).map(k =>
          h("div", {
            key: k.label,
            style: { display: "flex", alignItems: "center", gap: 6, padding: "6px 10px", borderRadius: 20, border: `1.5px solid ${k.default ? "#D4622A" : "#F0E6D3"}`, background: k.default ? "#FDE8D8" : "#FFF8F0" },
          },
            h("button", {
              onClick: () => toggleKeywordDefault(k.label),
              title: k.default ? "On by default — click to turn off" : "Off by default — click to turn on",
              style: { background: "none", border: "none", cursor: "pointer", fontSize: 14, padding: 0, color: k.default ? "#D4622A" : "#C0C0C0" },
            }, "★"),
            h("span", { style: { fontSize: 13, fontWeight: 600, color: k.default ? "#D4622A" : "#7A6A55" } }, k.label),
            h("button", {
              onClick: () => removeKeyword(k.label),
              style: { background: "none", border: "none", cursor: "pointer", color: "#C0392B", fontSize: 16, padding: 0, lineHeight: 1 },
            }, "×"),
          )
        ),
      ),
    ),

    // ── Ingredient AKAs ───────────────────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h(window.APP.CollapsibleSection, { title: `🧄 Ingredient AKAs${aliases.length ? ` (${aliases.length})` : ""}` },
      h("div", { className: "muted text-sm", style: { marginBottom: 12 } },
        "Other names for the same ingredient, so they match in the pantry and combine on the grocery list. Only exact names match — garlic powder stays separate from garlic."),
      aliases.length === 0 && h("div", { className: "muted text-sm italic", style: { marginBottom: 10 } }, "No AKAs yet."),
      aliases.map((a, i) =>
        h("div", { key: i, className: "flex gap-8", style: { alignItems: "center", marginBottom: 8 } },
          h("input", { className: "form-input", style: { flex: 2, minWidth: 0 }, value: a.name, onChange: e => updAlias(i, "name", e.target.value), placeholder: "e.g. pepper" }),
          h("span", { className: "muted text-xs" }, "aka"),
          h("input", { className: "form-input", style: { flex: 3, minWidth: 0 }, value: a.aka, onChange: e => updAlias(i, "aka", e.target.value), placeholder: "e.g. black pepper, cracked pepper" }),
          h("button", {
            onClick: () => removeAlias(i), title: "Remove",
            style: { background: "none", border: "none", cursor: "pointer", color: "#C0392B", fontSize: 18, padding: 0, lineHeight: 1 },
          }, "×"),
        )
      ),
      h(Btn, { label: "Add AKA", variant: "ghost", className: "btn-sm", onClick: addAlias }),
      h("div", { className: "muted text-xs", style: { marginTop: 8 } }, "Separate multiple AKAs with commas. Tap Save Settings to apply."),
      ),
    ),

    // ── Ingredient weights (per cup / item / can) ─────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h(window.APP.CollapsibleSection, { title: `⚖️ Ingredient weights${weights.length ? ` (${weights.length})` : ""}` },
      h("div", { className: "muted text-sm", style: { marginBottom: 12 } },
        "What a cup, one item, or a can of an ingredient weighs, so the app can convert between them and oz, lb and grams — a 10 lb bag of flour against \"2 cups flour\", a 3 lb bag of onions against \"2 onions\", a can of beans against \"14 oz beans\". Common ingredients are built in; add one here to change it or add another."),
      h("div", { style: { marginBottom: 12 } },
        h("input", { className: "form-input", value: weightCheck, onChange: e => setWeightCheck(e.target.value), placeholder: "Check an ingredient… (e.g. black beans)" }),
        weightCheck.trim() && h("div", { className: "text-sm", style: { marginTop: 6 } }, (() => {
          const U = window.APP.utils;
          U.setWeightPerCup(weights); // preview unsaved edits
          const fmt = g => g ? `${Math.round(g)} g (${(g / 28.3495).toFixed(1)} oz)` : h("span", { className: "muted" }, "not known");
          const out = [["1 cup", U.gramsPer("cup", weightCheck)], ["1 item", U.gramsPer("each", weightCheck)], ["1 can", U.gramsPer("can", weightCheck)]];
          U.setWeightPerCup(settings.weightPerCup);
          return out.map(([l, g]) => h("div", { key: l }, `${l} = `, fmt(g)));
        })()),
      ),
      weights.map((w, i) =>
        h("div", { key: i, style: { marginBottom: 10, paddingBottom: 10, borderBottom: "1px solid #F0E6D3" } },
          h("div", { className: "flex gap-8", style: { alignItems: "center", marginBottom: 6 } },
            h("input", { className: "form-input", style: { flex: 1, minWidth: 0 }, value: w.name, onChange: e => updWeight(i, "name", e.target.value), placeholder: "e.g. bread flour" }),
            h("button", {
              onClick: () => removeWeight(i), title: "Remove",
              style: { background: "none", border: "none", cursor: "pointer", color: "#C0392B", fontSize: 18, padding: 0, lineHeight: 1, flexShrink: 0 },
            }, "×"),
          ),
          h("div", { className: "flex gap-8", style: { alignItems: "center" } },
            h("span", { className: "muted text-sm", style: { flexShrink: 0 } }, "1"),
            h("select", { className: "form-input", style: { flex: 1, minWidth: 0, padding: "8px 4px" }, value: w.per || "cup", onChange: e => updWeight(i, "per", e.target.value) },
              h("option", { value: "cup" }, "cup"), h("option", { value: "each" }, "item"), h("option", { value: "can" }, "can")),
            h("span", { className: "muted text-sm", style: { flexShrink: 0 } }, "="),
            h(window.APP.AmountInput, { className: "form-input", style: { width: 64, flexShrink: 0 }, value: w.amount, onChange: v => updWeight(i, "amount", v), placeholder: "127" }),
            h("select", { className: "form-input", style: { width: 60, flexShrink: 0, padding: "8px 4px" }, value: w.unit || "g", onChange: e => updWeight(i, "unit", e.target.value) },
              h("option", { value: "g" }, "g"), h("option", { value: "oz" }, "oz")),
          ),
        )
      ),
      h(Btn, { label: "Add weight", variant: "ghost", className: "btn-sm", onClick: addWeight }),
      h("div", { className: "muted text-xs", style: { marginTop: 8 } }, "Can labels list the net weight (\"NET WT 15 OZ\"). Flour bags often list a 1/4 cup serving — multiply by 4. Tap Save Settings to apply."),
      ),
    ),

    // ── Receipt matches (learned when you link receipt items) ─────────────────
    h(Card, { style: { marginBottom: 16 } },
      h(window.APP.CollapsibleSection, { title: `🧾 Receipt Matches${(receiptMatches || []).length ? ` (${receiptMatches.length})` : ""}` },
      h("div", { className: "muted text-sm", style: { marginBottom: 12 } },
        "Receipt names you've linked to an ingredient. Next time one shows up on a receipt it's linked for you. Linking it differently on a receipt updates it here; removing one takes effect right away."),
      !(receiptMatches || []).length && h("div", { className: "muted text-sm italic" }, "No receipt matches yet — they're saved when you link items on a scanned receipt."),
      [...(receiptMatches || [])]
        .sort((a, b) => (a.receiptName || a.key).localeCompare(b.receiptName || b.key))
        .map(m => {
          const ing = (ingredients || []).find(i => i.id === m.ingredientId);
          return h("div", { key: m.id, className: "flex gap-8", style: { alignItems: "center", padding: "6px 0", borderBottom: "1px solid #F0E6D3" } },
            h("div", { className: "text-sm", style: { flex: 1, minWidth: 0, wordBreak: "break-word" } },
              h("span", { className: "muted" }, m.receiptName || m.key),
              " → ",
              ing ? h("span", { className: "font-bold" }, ing.name) : h("span", { className: "italic muted" }, "deleted ingredient"),
            ),
            h("button", {
              onClick: () => setReceiptMatches(list => list.filter(x => x.id !== m.id)), title: "Forget this match",
              style: { background: "none", border: "none", cursor: "pointer", color: "#C0392B", fontSize: 18, padding: 0, lineHeight: 1, flexShrink: 0 },
            }, "×"),
          );
        }),
      ),
    ),

    // ── Tag audit ─────────────────────────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif mb-4", style: { fontSize: 15 } }, "🏷️ Tag Audit"),
      h("div", { className: "muted text-sm", style: { marginBottom: 12 } }, "Pick a tag (or type a new one) and Claude will suggest which recipes should have it — you approve before anything's applied."),
      h("div", { className: "flex gap-8" },
        h("input", {
          className: "form-input", style: { flex: 1 }, list: "settings-tag-suggestions",
          value: tagAuditInput, onChange: e => setTagAuditInput(e.target.value),
          placeholder: "e.g. quick, kid-friendly…",
        }),
        h("datalist", { id: "settings-tag-suggestions" }, allTags.map(t => h("option", { key: t, value: t }))),
        h(Btn, {
          label: "Run Audit", variant: "ghost",
          onClick: () => { if (tagAuditInput.trim()) setAuditingTag(tagAuditInput.trim()); },
          disabled: !tagAuditInput.trim(),
        }),
      ),
      auditingTag && h(window.APP.TagAuditModal, {
        tag: auditingTag, recipes: recipes || [], setRecipes, addCost, showBanner,
        onClose: () => { setAuditingTag(null); setTagAuditInput(""); },
      }),
    ),

    // ── Export recipes ────────────────────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif mb-4", style: { fontSize: 15 } }, "📤 Export Recipes"),
      h("div", { className: "muted text-sm", style: { marginBottom: 12 } },
        `Save all ${(recipes || []).length} recipes as a CSV file (opens in Excel or Google Sheets).${canShareFiles ? " Share lets you email it to yourself." : ""}`),
      h("div", { className: "flex gap-8" },
        h(Btn, { label: "Download CSV", variant: "ghost", onClick: downloadRecipesCsv, disabled: !(recipes || []).length, style: { flex: 1 } }),
        canShareFiles && h(Btn, { label: "Share / Email", variant: "ghost", onClick: shareRecipesCsv, disabled: !(recipes || []).length, style: { flex: 1 } }),
      ),
    ),

    // ── Appliances ────────────────────────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif", style: { fontSize: 15, marginBottom: 4 } }, "🍳 My Appliances"),
      h("div", { className: "muted text-sm", style: { marginBottom: 14 } }, "The AI meal planner will prefer meals using these."),
      APPLIANCES.map(a =>
        h("label", { key: a, className: "appliance-row" },
          h("input", { type: "checkbox", checked: myAppliances.includes(a), onChange: () => toggleAppliance(a) }),
          h("span", { style: { fontSize: 14 } }, a),
        )
      ),
    ),

    // ── API cost ──────────────────────────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif mb-12", style: { fontSize: 15 } }, "💳 API Usage (Rolling 30 Days)"),
      h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", background: "#FFF8F0", borderRadius: 12 } },
        h("div", { className: "muted font-bold", style: { fontSize: 14 } }, "Estimated usage"),
        h("div", { className: "font-bold", style: { fontSize: 24, color: costTotal > 8 ? "#C0392B" : "#2A7D4F" } }, fmt$(costTotal)),
      ),
      costTotal > 8 && h("div", { className: "cost-warning" }, "⚠️ Approaching your expected limit. Check your Anthropic dashboard."),
      h("div", { className: "muted text-xs", style: { marginTop: 10 } }, "Estimates based on typical token usage per feature. Actual charges may vary slightly."),
      aiMine && h("div", { style: { marginTop: 12, paddingTop: 12, borderTop: "1px solid #F0E6D3" } },
        h("div", { className: "flex-center gap-8", style: { justifyContent: "space-between" } },
          h("div", { className: "text-sm font-bold" }, "This month's AI allowance"),
          h("div", { className: "text-sm font-bold", style: { color: aiMine.spent >= aiMine.limit ? "#C0392B" : "#2A7D4F" } }, `${fmt$(aiMine.spent)} of ${fmt$(aiMine.limit)}`)),
        h("div", { style: { height: 6, background: "#F0E6D3", borderRadius: 3, marginTop: 6, overflow: "hidden" } },
          h("div", { style: { height: "100%", width: `${Math.min(100, aiMine.limit ? 100 * aiMine.spent / aiMine.limit : 100)}%`, background: aiMine.spent >= aiMine.limit ? "#C0392B" : "#2A7D4F" } })),
        h("div", { className: "muted text-xs", style: { marginTop: 4 } }, aiMine.spent >= aiMine.limit
          ? "Used up — AI features pause until the 1st."
          : "Measured from actual usage for your whole household. Resets on the 1st."),
      ),
    ),

    // ── Admin (only the admin household sees this) ────────────────────────────
    aiMine?.isAdmin && h(Card, { style: { marginBottom: 16, border: "2px solid #6FA8C4" } },
      h("div", { className: "font-bold font-serif mb-12", style: { fontSize: 15 } }, "🛠 Admin · AI Limits"),
      !aiAll && h(Btn, { label: aiBusy ? "Loading…" : "Show households & limits", variant: "ghost", onClick: loadAdmin, disabled: aiBusy, className: "btn-full" }),
      aiAll && aiEdit && h("div", null,
        h(Input, { label: "Default monthly limit per household ($)", type: "number", value: aiEdit.defaultMonthly, onChange: v => setAiEdit(e => ({ ...e, defaultMonthly: v })) }),
        h("div", { className: "muted text-xs font-bold", style: { marginBottom: 4 } }, `${aiAll.households.length} households · ${aiAll.month}`),
        aiAll.households.map(x => h("div", { key: x.id, className: "flex gap-8", style: { alignItems: "center", padding: "6px 0", borderBottom: "1px solid #F0E6D3" } },
          h("div", { style: { flex: 1, minWidth: 0 } },
            h("div", { className: "text-sm font-bold", style: { wordBreak: "break-word" } }, `${x.name || "(no name)"}${x.id === settings.householdId ? " (you)" : ""}`),
            h("div", { className: "muted text-xs" }, `${x.id} · ${fmt$(x.thisMonth)} this month · ${fmt$(x.lastMonth)} last month`)),
          h("input", {
            className: "form-input-sm", type: "number", step: "0.5", min: "0", style: { width: 72, flexShrink: 0 },
            placeholder: String(aiEdit.defaultMonthly || ""), "aria-label": `Monthly limit for ${x.name || x.id}`,
            value: aiEdit.overrides[x.id] ?? "",
            onChange: e => setAiEdit(ed => ({ ...ed, overrides: { ...ed.overrides, [x.id]: e.target.value } })),
          }),
        )),
        h("div", { className: "muted text-xs", style: { margin: "6px 0 10px" } }, "Leave a household blank to use the default. 0 turns AI off for that household."),
        h(Btn, { label: aiBusy ? "Saving…" : "Save Limits", onClick: saveLimits, disabled: aiBusy, className: "btn-full" }),
      ),
      aiMsg && h("div", { className: aiMsg.startsWith("✓") ? "accent text-sm" : "warn text-sm", style: { marginTop: 8 } }, aiMsg),
    ),

    // ── Change PIN ────────────────────────────────────────────────────────────
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "font-bold font-serif mb-12", style: { fontSize: 15 } }, "🔐 Change PIN"),
      h(Input, { label: "New PIN",         type: "password", value: newPin1, onChange: setNewPin1, placeholder: "New PIN (min 4 digits)" }),
      h(Input, { label: "Confirm New PIN", type: "password", value: newPin2, onChange: setNewPin2, placeholder: "Repeat new PIN" }),
      pinMsg && h("div", { className: pinMsg.startsWith("✓") ? "accent text-sm" : "warn text-sm", style: { marginBottom: 8 } }, pinMsg),
      h(Btn, { label: "Update PIN", variant: "ghost", onClick: handleChangePin }),
      h("div", { className: "muted text-xs", style: { marginTop: 8 } }, "You will be asked to confirm your current PIN before the change is applied."),
    ),

    // ── Save ──────────────────────────────────────────────────────────────────
    h(Btn, {
      label: saved ? "✓ Saved!" : "Save Settings",
      onClick: saveAll,
      style: { width: "100%", background: saved ? "#2A7D4F" : "#D4622A", color: "#fff", border: "none", marginBottom: 8, justifyContent: "center" },
    }),
  );
};
