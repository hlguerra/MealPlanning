// ── js/screens/grocery.js ─────────────────────────────────────────────────────
window.APP = window.APP || {};
const { createElement: h, useState } = React;
const { Btn, Card, SectionHeader, EmptyState, CollapsibleSection, SyncIndicator } = window.APP;
const { uid, fmt$, callClaude, extractText, parseJSON, sectionFor } = window.APP.utils;
const { categorize } = window.APP;
const { SECTIONS, FLYER_LINKS } = window.APP;

// ── GroceryScreen ─────────────────────────────────────────────────────────────
window.APP.GroceryScreen = function({ groceryList, setGroceryList, staples, setStaples, settings, spending, onRecordPurchase, addCost, showBanner, priceListResults, setPriceListResults, knownIngredientNames, onCompleteList, ingredients, addNewIngredient, priceHistory, onSavePriceHistory, onSetSection, receiptMatches, setReceiptMatches, setHsaItems }) {
  const [selectedIng, setSelectedIng] = useState(null); // { id, name }
  const [qty,         setQty]         = useState("");
  const [unit,        setUnit]        = useState("");
  const [showStaples, setShowStaples] = useState(false);
  const [editingId,   setEditingId]   = useState(null); // grocery item id currently being quantity-edited
  const [editAmt,     setEditAmt]     = useState("");
  const [editUnit,    setEditUnit]    = useState("");
  const [editSection, setEditSection] = useState(null); // only set when a section is picked in the edit row
  const { UNITS } = window.APP;

  // Receipt scanning state
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError,   setScanError]   = useState("");
  const [receiptItems, setReceiptItems] = useState(null); // array under review, or null when not reviewing
  const [receiptStore, setReceiptStore] = useState("");   // free text, used only when "Other" is picked
  const [storeChoice,  setStoreChoice]  = useState("");   // a name from the list, "Other", or ""
  const storeNames = (FLYER_LINKS || []).map(f => f.name);
  const [receiptDate,  setReceiptDate]  = useState(new Date().toISOString().split("T")[0]);
  const [hsaReview,    setHsaReview]    = useState([]); // HSA/FSA-eligible lines under review (only when settings.flagHsa)
  const [receiptTotal, setReceiptTotal] = useState(0);  // receipt's final total — lets the Budget app match the card charge
  const fileInputRef = React.useRef(null);

  const handleReceiptFile = async e => {
    const all = Array.from(e.target.files || []);
    e.target.value = ""; // allow re-selecting the same files later
    if (!all.length) return;
    if (all.length > 4) showBanner("Only the first 4 screenshots were used.", "error");
    const files = all.slice(0, 4);
    setScanLoading(true); setScanError("");
    try {
      const { resizeImageToBase64, scanReceipt } = window.APP.utils;
      const images = await Promise.all(files.map(f => resizeImageToBase64(f)));
      const flagHsa = !!settings.flagHsa;
      const scan   = await scanReceipt(images, { flagHsa });
      addCost(flagHsa ? "receiptScanHsa" : "receiptScan");
      setHsaReview((scan.hsaItems || []).map(it => ({
        id: window.APP.utils.uid(), name: String(it.name || "").trim(), price: +it.price || 0, reason: String(it.reason || "").trim(),
      })));
      setReceiptTotal(scan.total || 0);
      // Pre-link items you've linked on an earlier receipt (skipping any whose ingredient was since deleted)
      const { receiptKey } = window.APP.utils;
      setReceiptItems((scan.items || []).map(it => {
        const m   = (receiptMatches || []).find(x => x.key === receiptKey(it.name));
        const ing = m && (ingredients || []).find(i => i.id === m.ingredientId);
        return {
          id: window.APP.utils.uid(), name: ing ? ing.name : (it.name || ""), rawName: it.name || "",
          ingredientId: ing ? ing.id : null, remembered: !!ing,
          amount: it.amount || 1, unit: it.unit || "count", price: it.price || 0,
        };
      }));

      // Pre-fill store and date from the receipt (you can still change both)
      const today = new Date().toISOString().split("T")[0];
      setStoreChoice(""); setReceiptStore("");
      if (scan.store) {
        const norm = s => String(s).toLowerCase().replace(/[^a-z]/g, "");
        const match = storeNames.find(s => norm(scan.store).includes(norm(s)));
        if (match) setStoreChoice(match);
        else { setStoreChoice("Other"); setReceiptStore(String(scan.store).trim()); }
      }
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(scan.date || "") && scan.date <= today;
      setReceiptDate(validDate ? scan.date : today);
    } catch (err) {
      console.error("Receipt scan failed:", err);
      setScanError(`Could not read that receipt (${String(err?.message || "unknown error").slice(0, 160)}). Try again, or add prices manually.`);
    }
    setScanLoading(false);
  };

  const updReceiptItem = (id, patch) => setReceiptItems(items => items.map(it => it.id === id ? { ...it, ...patch } : it));
  const removeReceiptItem = id => setReceiptItems(items => items.filter(it => it.id !== id));

  const [receiptToPantry, setReceiptToPantry] = useState(true); // also stock the pantry with linked receipt items
  const [receiptListMatches, setReceiptListMatches] = useState(null); // grocery list items that were on the receipt, pending "remove?" answer

  const updHsaItem    = (id, patch) => setHsaReview(items => items.map(it => it.id === id ? { ...it, ...patch } : it));
  const removeHsaItem = id => setHsaReview(items => items.filter(it => it.id !== id));
  const closeReceipt  = () => { setReceiptItems(null); setReceiptStore(""); setStoreChoice(""); setHsaReview([]); setReceiptTotal(0); };

  const confirmReceipt = () => {
    const linked = (receiptItems || []).filter(it => it.ingredientId);
    const ready  = linked.filter(it => it.amount && it.unit && it.price >= 0);
    const hsa    = hsaReview.filter(it => it.name.trim() && +it.price > 0);
    if (!ready.length && !hsa.length) { showBanner("Link at least one item before saving.", "error"); return; }
    const storeName = storeChoice === "Other" ? receiptStore.trim() : storeChoice;

    // HSA/FSA items: one entry per line, grouped by receiptId so the Budget app can match the receipt's card charge
    if (hsa.length && setHsaItems) {
      const receiptId = window.APP.utils.uid(), createdAt = Date.now();
      setHsaItems(list => [...(list || []), ...hsa.map(it => ({
        id: window.APP.utils.uid(), receiptId, date: receiptDate, store: storeName,
        name: it.name.trim(), price: Math.round(+it.price * 100) / 100, reason: it.reason || "",
        receiptTotal: +receiptTotal || null, createdAt,
      }))]);
    }
    if (!ready.length) {
      showBanner(`✓ Saved ${hsa.length} HSA item${hsa.length === 1 ? "" : "s"}`, "success");
      closeReceipt();
      return;
    }

    // Remember each receipt name → ingredient link for next time (re-linking a name replaces the old match)
    const { receiptKey } = window.APP.utils;
    const learned = linked.filter(it => receiptKey(it.rawName)).map(it => ({
      id: receiptKey(it.rawName), key: receiptKey(it.rawName), receiptName: it.rawName.trim(), ingredientId: it.ingredientId,
    }));
    if (learned.length && setReceiptMatches) setReceiptMatches(list => {
      const out = [...(list || [])];
      learned.forEach(n => {
        const i = out.findIndex(x => x.key === n.key);
        if (i === -1) out.push(n);
        else if (out[i].ingredientId !== n.ingredientId) out[i] = n;
      });
      return out;
    });

    onSavePriceHistory(ready, storeName, receiptDate);

    if (receiptToPantry && onCompleteList) {
      onCompleteList(linked.map(it => ({
        name: it.name, ingredientId: it.ingredientId, section: categorize(it.name),
        amount: it.amount !== "" && it.amount != null ? +it.amount : "", unit: it.unit || "",
      })));
      showBanner(`✓ Saved prices and added ${linked.length} item${linked.length === 1 ? "" : "s"} to pantry${hsa.length ? ` · ${hsa.length} HSA item${hsa.length === 1 ? "" : "s"} saved` : ""}`, "success");
    } else if (hsa.length) {
      showBanner(`✓ Saved prices · ${hsa.length} HSA item${hsa.length === 1 ? "" : "s"} saved`, "success");
    }

    // Only ask about the grocery list if something on it was actually on the receipt
    const matches = groceryList.filter(gi => linked.some(it => sameIngredient(gi, it)));
    setReceiptListMatches(matches.length ? matches : null);
    closeReceipt();
  };

  const removeReceiptMatchesFromList = () => {
    const ids = new Set((receiptListMatches || []).map(i => i.id));
    setGroceryList(l => l.filter(i => !ids.has(i.id)));
    showBanner(`✓ Removed ${ids.size} item${ids.size === 1 ? "" : "s"} from your grocery list`, "success");
    setReceiptListMatches(null);
  };

  // Purchase recording state
  const [showPurchase,   setShowPurchase]   = useState(false);
  const [purchaseAmount, setPurchaseAmount] = useState("");
  const [purchaseNote,   setPurchaseNote]   = useState("");
  const [showHistory,    setShowHistory]    = useState(false);
  const [clearPrompt,    setClearPrompt]    = useState(false); // "add checked items to pantry before clearing?"

  // ── Item actions ────────────────────────────────────────────────────────────
  const addItem = () => {
    if (!selectedIng) return;
    // Merges into an existing unchecked line for the same ingredient (summing qty)
    setGroceryList(l => window.APP.utils.mergeIntoList(l, [{
      name:    selectedIng.name,
      ingredientId: selectedIng.id,
      section: categorize(selectedIng.name),
      amount:  qty.trim() ? +qty : "",
      unit,
      misc:    true,
    }]));
    setSelectedIng(null);
    setQty("");
    setUnit("");
  };

  const toggleItem   = id => setGroceryList(l => l.map(i  => i.id === id ? { ...i, checked: !i.checked } : i));
  const deleteItem   = id => setGroceryList(l => l.filter(i => i.id !== id));

  const startEditQty  = item => { setEditingId(item.id); setEditAmt(item.amount !== "" && item.amount != null ? String(item.amount) : ""); setEditUnit(item.unit || ""); setEditSection(null); };
  const cancelEditQty = ()   => setEditingId(null);
  const saveEditQty   = id   => {
    // A section picked here is remembered for this ingredient everywhere
    const item = groceryList.find(i => i.id === id);
    if (editSection && item) onSetSection(item.name, editSection);
    setGroceryList(l => l.map(i => i.id === id
      ? { ...i, amount: editAmt.trim() ? +editAmt : "", unit: editUnit, checkAmount: false, ...(editSection ? { section: editSection } : {}) }
      : i));
    setEditingId(null);
  };
  const clearChecked = ()  => { setGroceryList(l => l.filter(i => !i.checked)); setClearPrompt(false); };
  const clearAll     = ()  => setGroceryList([]);

  // ── Staple actions ──────────────────────────────────────────────────────────
  // The checkbox shows whether the item is on the list at all. Unchecking only
  // removes lines added as a staple — not the same item added for a recipe.
  const { sameIngredient } = window.APP.utils;
  const stapleOnList = s => groceryList.some(i => sameIngredient(i, s));
  const toggleStaple = (staple, checked) => {
    if (checked) {
      setGroceryList(l => l.some(i => !i.checked && sameIngredient(i, staple))
        ? l
        : [...l, { id: uid(), name: staple.name, section: staple.section, checked: false, amount: "", unit: "", staple: true }]);
    } else {
      const fromRecipes = groceryList.some(i => !i.staple && sameIngredient(i, staple));
      setGroceryList(l => l.filter(i => !(i.staple && sameIngredient(i, staple))));
      if (fromRecipes) showBanner(`${staple.name} is still on the list for a recipe — remove it there if you don't need it.`, "error", 3500);
    }
  };
  const addStaple    = name => { const t = name.trim(); if (!t) return; setStaples(s => [...s, { id: uid(), name: t, section: categorize(t) }]); };
  const removeStaple = id   => setStaples(s => s.filter(x => x.id !== id));

  // ── Purchase recording ──────────────────────────────────────────────────────
  // Moves checked items into the pantry and off the list. The spending total is
  // optional — record it if you have it, skip it if you don't.
  const moveCheckedToPantry = () => {
    const bought = groceryList.filter(i => i.checked);
    if (!bought.length) return 0;
    if (onCompleteList) onCompleteList(bought);
    setGroceryList(l => l.filter(i => !i.checked)); // remove only the items just purchased; leave unchecked ones
    return bought.length;
  };

  const handleRecordPurchase = () => {
    const amt = parseFloat(purchaseAmount);
    const hasTotal = amt > 0;
    if (hasTotal) onRecordPurchase(amt, purchaseNote);
    const n = moveCheckedToPantry();
    setPurchaseAmount("");
    setPurchaseNote("");
    setShowPurchase(false);
    setClearPrompt(false);
    showBanner(hasTotal
      ? `✓ ${fmt$(amt)} recorded — ${n} item${n === 1 ? "" : "s"} added to pantry`
      : `✓ ${n} item${n === 1 ? "" : "s"} added to pantry`, "success");
  };

  const handleAddCheckedToPantry = () => {
    const n = moveCheckedToPantry();
    setClearPrompt(false);
    showBanner(`✓ ${n} item${n === 1 ? "" : "s"} added to pantry`, "success");
  };

  // Spending summary
  const currentMonth    = new Date().toISOString().slice(0, 7);
  const thisMonthSpend  = (spending || []).filter(e => e.month === currentMonth).reduce((s, e) => s + e.amount, 0);
  const allTimeSpend    = (spending || []).reduce((s, e) => s + e.amount, 0);

  // Group by month for history
  const spendByMonth = (spending || []).reduce((acc, e) => {
    if (!acc[e.month]) acc[e.month] = 0;
    acc[e.month] += e.amount;
    return acc;
  }, {});
  const sortedMonths = Object.keys(spendByMonth).sort().reverse();

  // ── Grouping ────────────────────────────────────────────────────────────────
  const grouped = SECTIONS.reduce((acc, s) => {
    // sectionFor applies sections you've picked; unknown ones fall under "Other"
    const items = groceryList.filter(i => sectionFor(i) === s);
    if (items.length) acc[s] = items;
    return acc;
  }, {});

  const checkedCount   = groceryList.filter(i => i.checked).length;

  // ── Render ──────────────────────────────────────────────────────────────────
  return h("div", null,
    h(SectionHeader, {
      title: "Grocery List",
      action: checkedCount > 0
        ? h(Btn, { label: `Clear ${checkedCount} ✓`, variant: "ghost", onClick: () => setClearPrompt(true), className: "btn-sm" })
        : null,
    }),

    // Clear checked — offer to move them to the pantry first so purchases aren't lost
    clearPrompt && checkedCount > 0 && h(Card, { style: { marginBottom: 16, border: "2px solid #2A7D4F" } },
      h("div", { className: "font-bold mb-8", style: { fontSize: 14 } }, `Add ${checkedCount} checked item${checkedCount === 1 ? "" : "s"} to your pantry before clearing?`),
      h("div", { className: "flex gap-8" },
        h(Btn, { label: "Cancel", variant: "ghost", onClick: () => setClearPrompt(false), style: { flex: 1 } }),
        h(Btn, { label: "Just Clear", variant: "danger", onClick: clearChecked, style: { flex: 1 } }),
        h(Btn, { label: "Add to Pantry", variant: "accent", onClick: handleAddCheckedToPantry, style: { flex: 1 } }),
      ),
    ),

    // Sync indicator
    h(SyncIndicator),

    // ── Scan receipt ──────────────────────────────────────────────────────────
    h("input", {
      ref: fileInputRef, type: "file", accept: "image/*", multiple: true,
      style: { display: "none" }, onChange: handleReceiptFile,
    }),
    h(Btn, {
      label: scanLoading ? "Reading receipt…" : "📷 Scan Receipt to Track Prices",
      variant: "sky",
      onClick: () => fileInputRef.current?.click(),
      disabled: scanLoading,
      className: "btn-full",
      style: { marginBottom: scanError ? 6 : 16 },
    }),
    scanError && h("div", { className: "warn text-sm", style: { marginBottom: 16 } }, scanError),

    receiptItems && h(Card, { style: { marginBottom: 16, border: "2px solid #6FA8C4" } },
      h("div", { className: "font-bold font-serif mb-12", style: { fontSize: 15 } }, `Review Receipt (${receiptItems.length} items)`),
      h("div", { className: "text-xs muted", style: { marginBottom: 10 } }, "Link each item to a standard ingredient to save its price. Unlinked items are skipped. Links are remembered for your next receipt."),
      h("div", { className: "flex gap-8", style: { marginBottom: 10 } },
        h("select", {
          className: "form-input-sm", style: { flex: 1, minWidth: 0 },
          value: storeChoice, onChange: e => setStoreChoice(e.target.value),
        },
          h("option", { value: "" }, "Store (optional)"),
          storeNames.map(s => h("option", { key: s, value: s }, s)),
          h("option", { value: "Other" }, "Other…"),
        ),
        h("input", { className: "form-input-sm", type: "date", style: { flexShrink: 0 }, value: receiptDate, onChange: e => setReceiptDate(e.target.value) }),
      ),
      storeChoice === "Other" && h("input", {
        className: "form-input-sm", style: { width: "100%", marginBottom: 10 },
        value: receiptStore, onChange: e => setReceiptStore(e.target.value), placeholder: "Store name",
      }),
      receiptItems.map(it =>
        h("div", { key: it.id, style: { padding: "8px 0", borderBottom: "1px solid #F0E6D3" } },
          // Item as printed on the receipt, in full, so you can tell what to link it to
          h("div", { className: "flex-center gap-8", style: { marginBottom: 6 } },
            h("div", { className: "font-bold", style: { flex: 1, minWidth: 0, fontSize: 13, wordBreak: "break-word" } }, it.rawName || it.name || "(unnamed item)"),
            h("button", { onClick: () => removeReceiptItem(it.id), style: { background: "none", border: "none", cursor: "pointer", color: "#C0392B", fontSize: 16, flexShrink: 0 } }, "×"),
          ),
          h("div", { style: { marginBottom: 6 } }, h(window.APP.IngredientSelect, {
            ingredients: ingredients || [],
            selectedId: it.ingredientId,
            onSelect: sel => updReceiptItem(it.id, { ingredientId: sel.id, name: sel.name, remembered: false }),
            onAddNew: name => addNewIngredient(name),
            flagged: !it.ingredientId,
            placeholder: "Link to ingredient…",
          })),
          it.remembered && h("div", { className: "text-xs muted", style: { marginTop: -2, marginBottom: 6 } }, "✓ Linked like last time"),
          h("div", { className: "flex gap-6", style: { alignItems: "center" } },
          h(window.APP.AmountInput, { style: { width: 60 }, value: it.amount, unit: it.unit, onChange: v => updReceiptItem(it.id, { amount: v }) }),
          h("select", {
            className: "form-input-sm", style: { width: 68 },
            value: it.unit, onChange: e => updReceiptItem(it.id, { unit: e.target.value }),
          },
            UNITS.map(u => h("option", { key: u, value: u }, u)),
          ),
          h("input", { className: "form-input-sm", style: { width: 70 }, type: "number", step: "0.01", value: it.price, onChange: e => updReceiptItem(it.id, { price: e.target.value }), placeholder: "$" }),
          ),
        )
      ),
      // HSA/FSA-eligible lines — saved separately, never linked to ingredients or priced
      hsaReview.length > 0 && h("div", { style: { marginTop: 14, padding: 10, background: "#EEF6F1", borderRadius: 8 } },
        h("div", { className: "font-bold", style: { fontSize: 13, marginBottom: 2 } }, `🩺 Possibly HSA/FSA eligible (${hsaReview.length})`),
        h("div", { className: "text-xs muted", style: { marginBottom: 6 } }, "Remove anything that isn't. These are saved for the Budget app, not as grocery prices."),
        hsaReview.map(it => h("div", { key: it.id, className: "flex gap-6", style: { alignItems: "center", padding: "4px 0" } },
          h("div", { style: { flex: 1, minWidth: 0 } },
            h("input", { className: "form-input-sm", style: { width: "100%" }, value: it.name, onChange: e => updHsaItem(it.id, { name: e.target.value }) }),
            it.reason && h("div", { className: "text-xs muted", style: { marginTop: 2 } }, it.reason)),
          h("input", { className: "form-input-sm", style: { width: 70, flexShrink: 0 }, type: "number", step: "0.01", value: it.price, onChange: e => updHsaItem(it.id, { price: e.target.value }), placeholder: "$" }),
          h("button", { onClick: () => removeHsaItem(it.id), "aria-label": "Not HSA eligible", style: { background: "none", border: "none", cursor: "pointer", color: "#C0392B", fontSize: 16, flexShrink: 0 } }, "×"),
        )),
      ),
      h("label", { className: "flex-center gap-8 text-sm", style: { marginTop: 12, cursor: "pointer" } },
        h("input", {
          type: "checkbox", checked: receiptToPantry, onChange: e => setReceiptToPantry(e.target.checked),
          style: { width: 18, height: 18, accentColor: "#2A7D4F", cursor: "pointer" },
        }),
        "Also add linked items to my pantry",
      ),
      h("div", { className: "flex gap-8", style: { marginTop: 12 } },
        h(Btn, { label: receiptToPantry ? "Save & Add to Pantry" : "Save Prices", variant: "accent", onClick: confirmReceipt, style: { flex: 1 } }),
        h(Btn, { label: "Cancel", variant: "ghost", onClick: closeReceipt }),
      ),
    ),

    // After a receipt is saved: offer to take what was bought off the grocery list
    receiptListMatches && h(Card, { style: { marginBottom: 16, border: "2px solid #2A7D4F" } },
      h("div", { className: "font-bold mb-8", style: { fontSize: 14 } },
        `${receiptListMatches.length} item${receiptListMatches.length === 1 ? " on your grocery list was" : "s on your grocery list were"} on this receipt. Remove ${receiptListMatches.length === 1 ? "it" : "them"} from the list?`),
      h("div", { className: "text-xs muted", style: { marginBottom: 10 } }, receiptListMatches.map(i => i.name).join(", ")),
      h("div", { className: "flex gap-8" },
        h(Btn, { label: "Keep on List", variant: "ghost", onClick: () => setReceiptListMatches(null), style: { flex: 1 } }),
        h(Btn, { label: "Remove from List", variant: "accent", onClick: removeReceiptMatchesFromList, style: { flex: 1 } }),
      ),
    ),

    // Add item — with optional quantity
    h(Card, { style: { marginBottom: 16 } },
      h("div", { className: "flex gap-8" },
        h(window.APP.IngredientSelect, {
          ingredients: ingredients || [],
          selectedId: selectedIng?.id,
          onSelect: sel => setSelectedIng(sel),
          onAddNew: name => addNewIngredient(name),
          placeholder: "Add item…",
        }),
        h(window.APP.AmountInput, {
          style: { width: 56, flexShrink: 0 },
          value: qty, unit,
          onChange: setQty,
          onKeyDown: e => e.key === "Enter" && addItem(),
          placeholder: "Qty",
        }),
        h("select", {
          className: "form-input-sm",
          style: { width: 74, flexShrink: 0 },
          value: unit,
          onChange: e => setUnit(e.target.value),
        },
          h("option", { value: "" }, "unit"),
          UNITS.map(u => h("option", { key: u, value: u }, u)),
        ),
        h(Btn, { label: "Add", onClick: addItem, style: { flexShrink: 0, marginRight: 4 } }),
      ),
    ),

    // Staples
    h(Card, { style: { marginBottom: 16 } },
      h(CollapsibleSection, { title: "📌 Staples" },
        staples.map(s =>
          h("div", { key: s.id, style: { display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: "1px solid #F0E6D3" } },
            h("input", {
              type: "checkbox",
              checked: stapleOnList(s),
              onChange: e => toggleStaple(s, e.target.checked),
              style: { width: 18, height: 18, accentColor: "#D4622A", cursor: "pointer" },
            }),
            h("span", { style: { flex: 1, fontSize: 14 } }, s.name),
            h("span", { className: "muted text-xs" }, sectionFor(s)),
            h("button", { onClick: () => removeStaple(s.id), style: { background: "none", border: "none", cursor: "pointer", color: "#C0392B", fontSize: 16, opacity: 0.5 } }, "×"),
          )
        ),
        h("input", {
          className: "form-input",
          style: { marginTop: 10 },
          placeholder: "Add staple… (press Enter)",
          onKeyDown: e => { if (e.key === "Enter" && e.target.value.trim()) { addStaple(e.target.value); e.target.value = ""; } },
        }),
      ),
    ),

    // Empty state
    groceryList.length === 0 && h(EmptyState, {
      icon: "🛒",
      title: "Your list is empty",
      sub: "Add items above or generate from your meal plan",
    }),

    // Grouped items
    Object.entries(grouped).map(([section, items]) =>
      h("div", { key: section, style: { marginBottom: 16 } },
        h("div", { className: "grocery-section-label" }, section),
        items.map(item =>
          h("div", { key: item.id, className: "grocery-item" },
            h("input", {
              type: "checkbox",
              checked: item.checked,
              onChange: () => toggleItem(item.id),
              style: { width: 18, height: 18, accentColor: "#2A7D4F", flexShrink: 0, cursor: "pointer" },
            }),
            editingId === item.id
              ? h("div", { className: "flex gap-6", style: { flex: 1, alignItems: "center", flexWrap: "wrap" } },
                  h("span", { style: { fontSize: 14, flexShrink: 0 } }, item.name),
                  h(window.APP.AmountInput, {
                    style: { width: 56 }, value: editAmt, unit: editUnit,
                    onChange: setEditAmt,
                    onKeyDown: e => e.key === "Enter" && saveEditQty(item.id),
                    autoFocus: true,
                  }),
                  h("select", {
                    className: "form-input-sm", style: { width: 74 },
                    value: editUnit, onChange: e => setEditUnit(e.target.value),
                  },
                    h("option", { value: "" }, "unit"),
                    UNITS.map(u => h("option", { key: u, value: u }, u)),
                  ),
                  h("button", { onClick: () => saveEditQty(item.id), style: { background: "none", border: "none", cursor: "pointer", color: "#2A7D4F", fontSize: 16 } }, "✓"),
                  h("button", { onClick: cancelEditQty, style: { background: "none", border: "none", cursor: "pointer", color: "#7A6A55", fontSize: 16 } }, "×"),
                  h(window.APP.SectionSelect, { value: editSection || sectionFor(item), onChange: setEditSection }),
                )
              : h("span", {
                  className: `grocery-item-name ${item.checked ? "checked" : ""}`,
                  onClick: () => startEditQty(item),
                  style: { cursor: "pointer" },
                  title: "Tap to edit quantity",
                },
                  item.name,
                  item.amount ? ` — ${window.APP.utils.fmtIngredient(item.amount, item.unit)}` : " — (tap to add qty)",
                  item.checkAmount && h("span", { className: "warn text-xs", style: { marginLeft: 6 } }, "⚠ check amount"),
                  item.notes && item.notes.length > 0 && h("span", { className: "muted text-xs", style: { marginLeft: 6, fontStyle: "italic" } }, `(${item.notes.join(", ")})`),
                ),
            editingId !== item.id && h("button", { className: "grocery-item-delete", onClick: () => deleteItem(item.id) }, "×"),
          )
        ),
      )
    ),

    // Bottom actions
    groceryList.length > 0 && h("div", { className: "flex", style: { justifyContent: "space-between", marginTop: 8, marginBottom: 16 } },
      h(Btn, { label: "Clear All", variant: "danger", onClick: clearAll, className: "btn-sm" }),
      checkedCount > 0 && h(Btn, {
        label: checkedCount === groceryList.length ? "Mark as Purchased" : `Mark ${checkedCount} as Purchased`,
        variant: "accent",
        icon: "🏷",
        onClick: () => setShowPurchase(true),
        className: "btn-sm",
      }),
    ),

    // Mark as purchased panel
    showPurchase && h(Card, { style: { marginBottom: 16, border: "2px solid #2A7D4F" } },
      h("div", { className: "font-bold font-serif mb-8", style: { fontSize: 15 } }, "🏷 Purchased"),
      h("div", { className: "muted text-sm", style: { marginBottom: 12 } },
        `${checkedCount} checked item${checkedCount === 1 ? "" : "s"} will move to your pantry. Add the total to track spending, or leave it blank.`),
      h("div", { className: "flex gap-8", style: { marginBottom: 10 } },
        h("div", { style: { flex: 1 } },
          h("div", { className: "form-label" }, "Total Amount ($) — optional"),
          h("input", {
            className: "form-input",
            type: "number", min: "0", step: "0.01",
            value: purchaseAmount,
            onChange: e => setPurchaseAmount(e.target.value),
            placeholder: "e.g. 87.42",
            autoFocus: true,
          }),
        ),
      ),
      h("div", { style: { marginBottom: 10 } },
        h("div", { className: "form-label" }, "Note (optional)"),
        h("input", {
          className: "form-input",
          value: purchaseNote,
          onChange: e => setPurchaseNote(e.target.value),
          placeholder: "e.g. Walmart weekly shop",
          onKeyDown: e => e.key === "Enter" && handleRecordPurchase(),
        }),
      ),
      h("div", { className: "flex gap-8" },
        h(Btn, { label: "Cancel", variant: "ghost", onClick: () => setShowPurchase(false), style: { flex: 1 } }),
        h(Btn, { label: parseFloat(purchaseAmount) > 0 ? "Save & Move to Pantry" : "Move to Pantry", variant: "accent", onClick: handleRecordPurchase, style: { flex: 1 } }),
      ),
    ),

    // Spending summary
    h(Card, { style: { marginBottom: 8 } },
      h(CollapsibleSection, { title: "💵 Spending History" },
        h("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 } },
          h("div", { style: { background: "#FFF8F0", borderRadius: 10, padding: "10px 12px", textAlign: "center" } },
            h("div", { className: "muted text-xs font-bold" }, "This Month"),
            h("div", { className: "primary font-bold", style: { fontSize: 20 } }, fmt$(thisMonthSpend)),
          ),
          h("div", { style: { background: "#FFF8F0", borderRadius: 10, padding: "10px 12px", textAlign: "center" } },
            h("div", { className: "muted text-xs font-bold" }, "All Time"),
            h("div", { className: "primary font-bold", style: { fontSize: 20 } }, fmt$(allTimeSpend)),
          ),
        ),
        sortedMonths.length === 0 && h("div", { className: "muted text-sm text-center" }, "No purchases recorded yet."),
        sortedMonths.map(month =>
          h("div", { key: month, style: { display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #F0E6D3", fontSize: 14 } },
            h("span", { className: "muted" }, new Date(month + "-02").toLocaleDateString("en-US", { month: "long", year: "numeric" })),
            h("span", { className: "font-bold" }, fmt$(spendByMonth[month])),
          )
        ),
      ),
    ),

    // Price comparison
    h(PriceCompareSection, { groceryList, settings, addCost, priceListResults, setPriceListResults }),

    // Weekly flyers
    h(Card, { style: { marginTop: 8 } },
      h(CollapsibleSection, { title: "📰 Weekly Flyers" },
        h("div", { className: "muted text-xs", style: { marginBottom: 12 } }, "Tap to open this week's ad in your browser."),
        h("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 } },
          (FLYER_LINKS || []).map(f =>
            h("a", {
              key: f.name,
              href: f.url,
              target: "_blank",
              rel: "noopener noreferrer",
              style: { display: "block", padding: "10px 12px", borderRadius: 10, border: "1.5px solid #F0E6D3", background: "#FFF8F0", fontSize: 13, fontWeight: 600, color: "#D4622A", textDecoration: "none", textAlign: "center", fontFamily: "'DM Sans',sans-serif" },
            }, f.name)
          ),
        ),
      ),
    ),
  );
};

// ── PriceCompareSection ───────────────────────────────────────────────────────
function PriceCompareSection({ groceryList, settings, addCost, priceListResults, setPriceListResults }) {
  const [open,    setOpen]    = useState(false);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");

  const result = priceListResults;

  const compare = async () => {
    if (!groceryList.length) return;
    setLoading(true); setError("");

    const items = groceryList.map(i => i.name).join(", ");
    const zip   = settings.zipCode || "44691";

    try {
      const data = await callClaude({
        maxTokens: 400,
        messages: [{
          role: "user",
          content: `Based on typical grocery prices near Wooster OH (zip ${zip}), estimate total basket cost for: ${items}. Compare Walmart, Meijer, Aldi, Marc's, Buehler's. Top 3 by lowest total. Flag 2-3 biggest savings. Return ONLY JSON: {"stores":[{"name":"","estimatedTotal":0,"note":""}],"biggestSavings":[{"item":"","bestStore":"","bestPrice":0,"vs":"","vsPrice":0}]}`,
        }],
      });

      const text   = extractText(data.content);
      const parsed = parseJSON(text);
      setPriceListResults(parsed);
      addCost("priceList");
    } catch {
      setError("Could not load price comparison. Try again.");
    }
    setLoading(false);
  };

  return h(Card, { style: { marginTop: 8 } },
    h("button", {
      className: "collapsible-toggle",
      onClick: () => setOpen(v => !v),
      type: "button",
    },
      h("span", { className: "font-bold font-serif", style: { fontSize: 14 } }, "💰 Compare Prices"),
      h("span", { className: "muted", style: { fontSize: 18 } }, open ? "▲" : "▼"),
    ),

    open && h("div", { style: { marginTop: 12 } },
      h("div", { className: "muted text-xs", style: { marginBottom: 10 } },
        "Estimates based on typical Wooster-area prices. Not live data — verify before shopping.",
      ),

      // Show results with X to clear
      result
        ? h("div", null,
            h("div", { className: "flex-between mb-8" },
              h("div", { className: "price-disclaimer", style: { margin: 0 } }, "* Estimates only"),
              h("button", {
                onClick: () => setPriceListResults(null),
                style: { background: "none", border: "none", cursor: "pointer", color: "#7A6A55", fontSize: 18, lineHeight: 1 },
                title: "Clear results",
              }, "×"),
            ),
            (result.stores || []).map((s, i) =>
              h("div", { key: i, style: { display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid #F0E6D3" } },
                h("div", { className: `price-rank ${i === 0 ? "price-rank-1" : "price-rank-n"}` }, i + 1),
                h("div", { style: { flex: 1 } },
                  h("div", { className: "font-bold", style: { fontSize: 14 } }, s.name),
                  s.note && h("div", { className: "muted text-sm" }, s.note),
                ),
                h("div", { className: "accent font-bold", style: { fontSize: 16 } }, fmt$(s.estimatedTotal)),
              )
            ),
            result.biggestSavings?.length > 0 && h("div", { style: { marginTop: 12 } },
              h("div", { className: "grocery-section-label mb-6" }, "🏷 Biggest Savings"),
              result.biggestSavings.map((s, i) =>
                h("div", { key: i, style: { fontSize: 13, padding: "6px 0", borderBottom: "1px solid #F0E6D3" } },
                  h("span", { className: "font-bold" }, s.item), ": ",
                  s.bestStore, " ",
                  h("span", { className: "accent font-bold" }, fmt$(s.bestPrice)),
                  " vs ", s.vs, " ", fmt$(s.vsPrice),
                )
              ),
            ),
          )
        : h(Btn, {
            label: loading ? "Comparing…" : "Compare Full List",
            icon: "🔍",
            onClick: compare,
            disabled: loading || !groceryList.length,
            className: "btn-full",
          }),

      error && h("div", { className: "warn text-sm mt-8" }, error),
    ),
  );
}
