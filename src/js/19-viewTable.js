PH.viewTable = function() {
  var cfg = PH.config;
  var store = PH.store;
  var util = PH.util;
  var el = PH.dom.el;
  var text = PH.dom.text;
  var ROW_H_FALLBACK = 40;
  var rowHeightCache = null;
  function rowHeight() {
    if (rowHeightCache) return rowHeightCache;
    var fromCss = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--row-h"));
    rowHeightCache = Number.isFinite(fromCss) && fromCss > 0 ? fromCss : ROW_H_FALLBACK;
    return rowHeightCache;
  }
  var BUFFER_ROWS = 12;
  var FILTER_ICON = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16l-6 7v5l-4 2v-7Z" stroke-linejoin="round"></path></svg>';
  var FILL_ICON = '<svg class="icon" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5.5" r="1.8"></circle><circle cx="12" cy="12" r="1.8"></circle><circle cx="12" cy="18.5" r="1.8"></circle></svg>';
  function formatCell(value, columnKey) {
    return PH.format.cell(value, columnKey);
  }
  function createTable(container, opts) {
    var ROW_H = rowHeight();
    var state = {
      columns: opts.columns,
      rows: [],
      filterRows: opts.filterRows || [],
      scopeRowIds: opts.scopeRowIds || null,
      rowKind: opts.rowKind || function(row) {
        return row && row.__pageBreak ? "page-break" : "data";
      },
      onRowDelete: opts.onRowDelete || null,
      onRowDrilldown: opts.onRowDrilldown || null,
      fillableColumns: opts.fillableColumns || [],
      quantityColumns: opts.quantityColumns || [],
      selection: null,
      activeFillMenu: null,
      activeFilterMenu: null
    };
    var root = el("div", {
      class: "table-wrap"
    });
    if (!container.hasAttribute("tabindex")) container.setAttribute("tabindex", "-1");
    container.style.outline = "none";
    var scroller = el("div", {
      class: "grid-scroller"
    });
    var sizer = el("div", {
      style: "position:relative;"
    });
    var headerWrap = el("div", {
      class: "grid-header"
    });
    var headerTable = el("table", {
      class: "grid",
      role: "presentation"
    });
    var bodyTable = el("table", {
      class: "grid",
      role: "grid",
      "aria-label": "جدول التقرير"
    });
    bodyTable.style.position = "absolute";
    bodyTable.style.top = "0";
    bodyTable.style.width = "100%";
    var columnWeights = window.matchMedia("(max-width: 740px)").matches ? Object.assign({}, cfg.COLUMN_WEIGHTS, { name: 1.6, unit: 0.8 }) : cfg.COLUMN_WEIGHTS;
    var totalWeight = state.columns.reduce(function(sum, col) {
      return sum + Math.max(columnWeights[col] || 1, 1.15);
    }, 0);
    function addColgroup(table) {
      var group = el("colgroup");
      state.columns.forEach(function(col) {
        group.appendChild(el("col", {
          style: "width:" + (Math.max(columnWeights[col] || 1, 1.15) / totalWeight * 100).toFixed(3) + "%;"
        }));
      });
      table.appendChild(group);
    }
    var minTableWidth = Math.round(totalWeight * 96) + "px";
    headerTable.style.minWidth = minTableWidth;
    bodyTable.style.minWidth = minTableWidth;
    addColgroup(headerTable);
    addColgroup(bodyTable);
    var thead = el("thead");
    var thByCol = Object.create(null);
    function sortInfo(col) {
      var levels = opts.queryState && opts.queryState.sortLevels || [];
      for (var si = 0; si < levels.length; si++) {
        if (levels[si].column === col) return {
          level: levels[si],
          index: si,
          count: levels.length
        };
      }
      return null;
    }
    function sortGlyph(info) {
      if (!info) return "";
      var arrow = info.level.direction === "asc" ? "▲" : "▼";
      return info.count > 1 ? arrow + (info.index + 1) : arrow;
    }
    function renderHeader() {
      thead.innerHTML = "";
      var headerRow = el("tr");
      state.columns.forEach(function(col) {
        var isNum = cfg.isNumericColumn(col);
        var th = el("th", {
          scope: "col",
          tabindex: "0",
          role: "columnheader",
          "data-col": col,
          class: isNum ? "is-num" : "",
          title: "انقر للفرز · Shift للفرز المتعدد"
        });
        var inner = el("div", {
          class: "th-inner"
        });
        var label = el("span", {
          class: "th-label"
        }, [ text(cfg.COLUMN_LABELS[col] || col) ]);
        var sortEl = el("span", {
          class: "th-sort",
          "aria-hidden": "true"
        });
        inner.appendChild(label);
        inner.appendChild(sortEl);
        if (col !== "actions" && col !== "id") {
          var filterBtn = PH.dom.trustedSvg("button", {
            class: "th-btn",
            type: "button",
            "aria-label": "تصفية " + (cfg.COLUMN_LABELS[col] || col),
            title: "تصفية"
          }, FILTER_ICON);
          filterBtn.addEventListener("click", function(e) {
            e.stopPropagation();
            toggleFilterMenu(col, filterBtn);
          });
          inner.appendChild(filterBtn);
          th.__filterBtn = filterBtn;
        }
        if (state.fillableColumns.indexOf(col) !== -1) {
          var menuBtn = PH.dom.trustedSvg("button", {
            class: "th-btn",
            type: "button",
            "aria-label": "ملء الفراغات",
            title: "ملء الفراغات"
          }, FILL_ICON);
          menuBtn.addEventListener("click", function(e) {
            e.stopPropagation();
            toggleFillMenu(col, menuBtn);
          });
          inner.appendChild(menuBtn);
        }
        th.appendChild(inner);
        th.__sortEl = sortEl;
        thByCol[col] = th;
        function triggerSort(e) {
          if (col === "actions") return;
          if (opts.onSort) opts.onSort(col, e.shiftKey);
        }
        th.addEventListener("click", function(e) {
          if (e.target.closest && e.target.closest(".th-btn")) return;
          triggerSort(e);
        });
        th.addEventListener("keydown", function(e) {
          if (e.target !== th) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            triggerSort(e);
          }
        });
        headerRow.appendChild(th);
      });
      thead.appendChild(headerRow);
      updateHeaderState();
    }
    function updateHeaderState() {
      var filters = opts.queryState && opts.queryState.filters || [];
      state.columns.forEach(function(col) {
        var th = thByCol[col];
        if (!th) return;
        var info = sortInfo(col);
        th.__sortEl.textContent = sortGlyph(info);
        th.setAttribute("aria-sort", info ? info.level.direction === "asc" ? "ascending" : "descending" : "none");
        var hasFilter = filters.some(function(f) {
          return f.column === col;
        });
        th.classList.toggle("has-filter", hasFilter);
        if (th.__filterBtn) th.__filterBtn.classList.toggle("th-btn--active", hasFilter);
      });
    }
    renderHeader();
    headerTable.appendChild(thead);
    function filterLabel(val, column) {
      if (val === null) return "(فارغ)";
      if (typeof val === "bigint" || typeof val === "number" || typeof val === "boolean") return formatCell(val, column);
      return String(val);
    }
    function toggleFilterMenu(column, anchorEl) {
      var wasOpenFor = state.activeFilterMenu && state.activeFilterMenu.__column;
      closeFillMenu();
      closeFilterMenu();
      if (wasOpenFor === column) return;
      var uniqueValues = [];
      var seen = new Map;
      var hasBlanks = false;
      (state.filterRows.length ? state.filterRows : state.rows).forEach(function(row) {
        if (!row || row.__pageBreak || row.isGrandTotal || row.isSubtotal) return;
        var v = row[column];
        if (util.isBlank(v)) {
          hasBlanks = true;
          return;
        }
        if (!seen.has(v)) {
          seen.set(v, true);
          uniqueValues.push(v);
        }
      });
      uniqueValues.sort(function(a, b) {
        if (typeof a === "bigint" && typeof b === "bigint") return a < b ? -1 : a > b ? 1 : 0;
        if (typeof a === "number" && typeof b === "number") return a - b;
        return util.collatorAr().compare(String(a), String(b));
      });
      var optionValues = uniqueValues.slice();
      if (hasBlanks) optionValues.push(null);
      var activeFilter = null;
      if (opts.queryState && opts.queryState.filters) {
        activeFilter = opts.queryState.filters.filter(function(f) {
          return f.column === column && f.kind === "text-checklist";
        })[0];
      }
      var activeValues = activeFilter ? activeFilter.values : optionValues.slice();
      var menu = el("div", {
        class: "panel-2 fill-menu filter-menu-open",
        style: "position:fixed; z-index:95; max-height:320px; width:240px; display:flex; flex-direction:column; padding:6px;"
      });
      menu.__column = column;
      var checkboxes = [];
      var itemEls = [];
      function emitChange() {
        var selected = checkboxes.filter(function(b) {
          return b.checked;
        }).map(function(b) {
          return b.__value;
        });
        if (!selected.length) return;
        if (opts.onFilterChange) opts.onFilterChange(column, selected, optionValues.length);
      }
      if (optionValues.length > 8) {
        var findInput = el("input", {
          class: "input",
          type: "search",
          placeholder: "بحث في القيم…",
          style: "height:32px; margin-bottom:6px; flex:none;"
        });
        findInput.addEventListener("input", function() {
          var q = PH.normalize.arabicNormalize(findInput.value);
          itemEls.forEach(function(item) {
            item.style.display = !q || item.__norm.indexOf(q) !== -1 ? "" : "none";
          });
        });
        menu.appendChild(findInput);
        setTimeout(function() {
          findInput.focus();
        }, 0);
      }
      if (optionValues.length > 1) {
        var headerRow = el("div", {
          class: "row",
          style: "gap:var(--sp-1); padding:0 2px 6px; border-bottom:1px solid var(--line); margin-bottom:4px; flex:none;"
        });
        var selectAllBtn = el("button", {
          class: "btn btn--tertiary",
          type: "button",
          style: "font-size:var(--fs-caption);"
        }, [ text("تحديد الكل") ]);
        selectAllBtn.addEventListener("click", function() {
          checkboxes.forEach(function(b) {
            b.checked = true;
          });
          emitChange();
        });
        var selectNoneBtn = el("button", {
          class: "btn btn--tertiary",
          type: "button",
          style: "font-size:var(--fs-caption);"
        }, [ text("إلغاء التحديد") ]);
        selectNoneBtn.addEventListener("click", function() {
          checkboxes.forEach(function(b) {
            b.checked = false;
          });
        });
        headerRow.appendChild(selectAllBtn);
        headerRow.appendChild(selectNoneBtn);
        menu.appendChild(headerRow);
      }
      var list = el("div", {
        style: "overflow:auto; min-height:0;"
      });
      if (!optionValues.length) list.appendChild(el("div", {
        class: "fs-caption text-soft",
        style: "padding:8px 10px;"
      }, [ text("لا توجد قيم") ]));
      optionValues.forEach(function(val) {
        var checked = activeValues.indexOf(val) !== -1;
        var item = el("label", {
          class: "fill-menu__item"
        });
        var box = el("input", {
          type: "checkbox"
        });
        box.checked = checked;
        box.__value = val;
        checkboxes.push(box);
        var labelText = filterLabel(val, column);
        item.__norm = PH.normalize.arabicNormalize(labelText);
        item.appendChild(box);
        item.appendChild(el("span", {
          style: "overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"
        }, [ text(labelText) ]));
        box.addEventListener("change", emitChange);
        itemEls.push(item);
        list.appendChild(item);
      });
      menu.appendChild(list);
      document.body.appendChild(menu);
      var MENU_POS = {
        margin: 6,
        gap: 4,
        fallbackWidth: 240,
        align: "start"
      };
      PH.popover.position(menu, anchorEl, MENU_POS);
      state.activeFilterMenu = menu;
      var popHandle = PH.popover.attach(menu, anchorEl, {
        onClose: closeFilterMenu,
        closeOnEscape: true,
        returnFocus: false,
        position: MENU_POS
      });
      menu.__cleanup = popHandle.cleanup;
    }
    function closeFilterMenu() {
      if (state.activeFilterMenu) {
        if (state.activeFilterMenu.__cleanup) state.activeFilterMenu.__cleanup();
        PH.popover.fadeOutAndRemove(state.activeFilterMenu);
        state.activeFilterMenu = null;
      }
    }
    var tbody = el("tbody");
    bodyTable.appendChild(tbody);
    scroller.appendChild(sizer);
    sizer.appendChild(bodyTable);
    headerWrap.appendChild(headerTable);
    root.appendChild(headerWrap);
    root.appendChild(scroller);
    if (opts.hint || opts.onQuickAdd) {
      var foot = el("div", {
        class: "grid-foot"
      });
      if (opts.onQuickAdd) {
        var quickAdd = PH.dom.trustedSvg("button", {
          class: "grid-foot__add",
          type: "button"
        }, '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg><span>صف جديد</span>');
        quickAdd.addEventListener("click", opts.onQuickAdd);
        foot.appendChild(quickAdd);
      }
      if (opts.hint) foot.appendChild(el("span", {
        class: "grid-foot__hint"
      }, [ text(opts.hint) ]));
      root.appendChild(foot);
    }
    container.innerHTML = "";
    container.appendChild(root);
    function toggleFillMenu(column, anchorEl) {
      var wasOpenFor = state.activeFillMenu && state.activeFillMenu.__column;
      closeFillMenu();
      closeFilterMenu();
      if (wasOpenFor === column) return;
      var isQuantity = state.quantityColumns.indexOf(column) !== -1;
      var menu = el("div", {
        class: "panel-2 fill-menu",
        style: "position:fixed; z-index:95;"
      });
      menu.__column = column;
      function makeItem(labelText, dir) {
        var item = el("button", {
          class: "fill-menu__item",
          type: "button",
          style: "width:100%; text-align:start;"
        }, [ text(labelText) ]);
        item.addEventListener("click", function() {
          runFillFromMenu(column, dir, isQuantity, menu);
        });
        return item;
      }
      menu.appendChild(el("div", {
        class: "fs-caption text-soft",
        style: "padding:4px 10px 6px;"
      }, [ text("ملء الفراغات — " + (cfg.COLUMN_LABELS[column] || column)) ]));
      menu.appendChild(makeItem("↓ من القيمة السابقة (لأسفل)", "down"));
      menu.appendChild(makeItem("↑ من القيمة التالية (لأعلى)", "up"));
      menu.appendChild(el("div", {
        class: "fs-caption text-faint",
        style: "padding:6px 10px 2px;"
      }, [ text("اختصار: Ctrl+D على خلية محددة") ]));
      document.body.appendChild(menu);
      var FILL_MENU_POS = {
        margin: 6,
        gap: 4,
        fallbackWidth: 220,
        align: "end"
      };
      PH.popover.position(menu, anchorEl, FILL_MENU_POS);
      state.activeFillMenu = menu;
      var popHandle = PH.popover.attach(menu, anchorEl, {
        onClose: closeFillMenu,
        closeOnEscape: true,
        returnFocus: false,
        position: FILL_MENU_POS
      });
      menu.__cleanup = popHandle.cleanup;
    }
    function closeFillMenu() {
      if (state.activeFillMenu) {
        if (state.activeFillMenu.__cleanup) state.activeFillMenu.__cleanup();
        PH.popover.fadeOutAndRemove(state.activeFillMenu);
        state.activeFillMenu = null;
      }
    }
    function runFillFromMenu(column, direction, isQuantity, menu) {
      if (isQuantity) {
        menu.innerHTML = "";
        var confirmBox = el("div", {
          class: "fill-confirm"
        }, [ text("ملء الكميات ينشئ حركات غير موجودة في المصدر.") ]);
        var confirmBtn = el("button", {
          class: "btn--secondary btn",
          type: "button",
          style: "height:28px;"
        }, [ text("تأكيد") ]);
        confirmBtn.addEventListener("click", function() {
          doFill(column, direction);
          closeFillMenu();
        });
        confirmBox.appendChild(confirmBtn);
        menu.appendChild(confirmBox);
        return;
      }
      doFill(column, direction);
      closeFillMenu();
    }
    function doFill(column, direction) {
      if (state.fillableColumns.indexOf(column) === -1) {
        if (opts.onToast) opts.onToast("لا يمكن ملء هذا العمود", false);
        return;
      }
      var rows = store.getSourceRows();
      var result = store.fillBlanks(rows, {
        column,
        direction,
        mode: "blanksOnly",
        boundaryColumn: "book",
        scopeRowIds: state.scopeRowIds
      });
      if (!result.filledCount) {
        if (opts.onToast) opts.onToast("لا توجد خلايا فارغة قابلة للملء في «" + (cfg.COLUMN_LABELS[column] || column) + "»", false);
        return;
      }
      store.setSourceRows(result.rows, "ملء الفراغات: " + (cfg.COLUMN_LABELS[column] || column));
      if (opts.onToast) opts.onToast("تم ملء " + result.filledCount + " خلية", true);
    }
    function ownIds(row) {
      return row.__ownIds || row.sourceIds || [];
    }
    function rowKey(row) {
      if (!row || row.__pageBreak) return null;
      if (row.id) return row.id;
      if (row.isGrandTotal || row.isSubtotal) return null;
      return ownIds(row)[0] || null;
    }
    function indexOfKey(key, hint) {
      if (key === null) return -1;
      if (rowKey(state.rows[hint]) === key) return hint;
      for (var i = 0; i < state.rows.length; i++) if (rowKey(state.rows[i]) === key) return i;
      return -1;
    }
    function setRows(rows, moreOpts) {
      finishEdit(false);
      state.rows = rows;
      var sel = state.selection;
      if (sel) {
        var found = indexOfKey(sel.key, sel.rowIndex);
        if (found === -1) {
          found = Math.min(sel.rowIndex, rows.length - 1);
          if (rows[found] && rows[found].__pageBreak) found = nextDataIndex(found, -1);
        }
        if (found < 0) state.selection = null; else {
          sel.rowIndex = found;
          sel.key = rowKey(rows[found]);
        }
      }
      if (moreOpts) {
        if (moreOpts.filterRows !== undefined) state.filterRows = moreOpts.filterRows;
        if (moreOpts.scopeRowIds !== undefined) state.scopeRowIds = moreOpts.scopeRowIds;
      }
      updateHeaderState();
      bodyTable.setAttribute("aria-rowcount", String(rows.length));
      sizer.style.height = rows.length * ROW_H + "px";
      renderWindow(true);
    }
    var lastFirstIdx = -1, lastLastIdx = -1, lastRowsRef = null;
    var rendered = new Map;
    function reconcile(next) {
      rendered.forEach(function(entry, index) {
        if (next.get(index) !== entry) entry.tr.remove();
      });
      var cursor = tbody.firstChild;
      next.forEach(function(entry) {
        if (entry.tr === cursor) cursor = cursor.nextSibling; else tbody.insertBefore(entry.tr, cursor);
      });
      rendered = next;
      paintSelection();
    }
    function cellAt(rowIndex, col) {
      var entry = rendered.get(rowIndex);
      return entry ? entry.tr.querySelector('td[data-col="' + col + '"]') : null;
    }
    var paintedCell = null, paintedRow = null;
    function paintSelection() {
      if (paintedCell) paintedCell.classList.remove("cell--selected");
      if (paintedRow) paintedRow.removeAttribute("aria-selected");
      var sel = state.selection;
      paintedCell = sel ? cellAt(sel.rowIndex, sel.column) : null;
      paintedRow = paintedCell ? paintedCell.parentNode : null;
      if (paintedCell) paintedCell.classList.add("cell--selected");
      if (paintedRow) paintedRow.setAttribute("aria-selected", "true");
    }
    function renderWindow(force) {
      var scrollTop = scroller.scrollTop;
      var viewportH = scroller.clientHeight || 600;
      var firstIdx = Math.max(0, Math.floor(scrollTop / ROW_H) - BUFFER_ROWS);
      var lastIdx = Math.min(state.rows.length, Math.ceil((scrollTop + viewportH) / ROW_H) + BUFFER_ROWS);
      if (!force && firstIdx === lastFirstIdx && lastIdx === lastLastIdx && state.rows === lastRowsRef) return;
      lastFirstIdx = firstIdx;
      lastLastIdx = lastIdx;
      lastRowsRef = state.rows;
      bodyTable.style.transform = "translateY(" + firstIdx * ROW_H + "px)";
      var next = new Map;
      for (let i = firstIdx; i < lastIdx; i++) {
        let row = state.rows[i];
        if (!row) continue;
        var known = rendered.get(i);
        var number = opts.rowNumber && !row.__pageBreak ? opts.rowNumber(row) : null;
        if (known && known.row === row && known.number === number) {
          next.set(i, known);
          continue;
        }
        var kind = state.rowKind(row, i);
        var tr = el("tr", {
          style: "height:" + ROW_H + "px;",
          "aria-rowindex": String(i + 1),
          "data-row-id": row.id || "",
          "data-row-index": String(i)
        });
        if (kind === "page-break") {
          tr.className = "page-break-row";
          var pbTd = el("td", {
            colspan: String(state.columns.length)
          }, [ el("span", {
            class: "page-break-row__caption"
          }, [ text("نهاية الصفحة " + (row.__pageBreakPage || "")) ]) ]);
          tr.appendChild(pbTd);
          next.set(i, {
            row,
            tr,
            number
          });
          continue;
        }
        if (row.isGrandTotal) tr.classList.add("row-total"); else if (row.isSubtotal) tr.classList.add("row-subtotal");
        if (row.cumulative !== null && row.cumulative !== undefined) tr.classList.add("block-close");
        state.columns.forEach(function(col) {
          var val = row[col];
          var td = el("td", {
            "data-row-index": String(i),
            "data-col": col
          });
          if (col === "actions") {
            td.appendChild(PH.dom.trustedSvg("button", {
              class: "row-delete-btn",
              type: "button",
              title: "حذف الصف",
              "aria-label": "حذف الصف",
              "data-row-delete": "1"
            }, '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5"></path></svg>'));
            tr.appendChild(td);
            return;
          }
          if (cfg.MONEY_COLUMNS[col]) td.classList.add("cell-num", "money"); else if (cfg.alignEnd(col, val)) td.classList.add("cell-num");
          if (col === "negativeStock" && val === true) td.classList.add("cell--alert");
          if (row.__filled && row.__filled[col]) {
            td.classList.add("cell--filled");
            td.title = "قيمة مملوءة تلقائيًا";
          }
          var display = col === "id" && number !== null ? String(number) : formatCell(val, col);
          if (col === 'id' && opts.onRowOpen) {
            var edit = el('button',{type:'button',class:'edit-row','aria-label':'فتح تفاصيل الصف '+display,title:'تفاصيل الصف'});
            edit.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10 5v14"/></svg>';
            td.appendChild(edit);
          }
          td.appendChild(text(display));
          if (display && display.length > 14) td.title = td.title || display;
          tr.appendChild(td);
        });
        next.set(i, {
          row,
          tr,
          number
        });
      }
      reconcile(next);
    }
    function activateRow(row, col) {
      if (!row || row.__pageBreak || !opts.onRowDrilldown) return;
      var ids = col === "cumulative" ? row.sourceIds || [] : ownIds(row);
      if (ids.length) opts.onRowDrilldown(ids);
    }
    var editing = null;
    function canEdit(row, col) {
      return !!(opts.canEdit && row && !row.__pageBreak && opts.canEdit(row, col));
    }
    function toast(message) {
      if (opts.onToast) opts.onToast(message, false);
    }
    function setOption(ed, index) {
      ed.active = index;
      Array.prototype.forEach.call(ed.menu.children, function(node, i) {
        node.classList.toggle("is-active", i === index);
        node.setAttribute("aria-selected", i === index ? "true" : "false");
        if (i === index) node.scrollIntoView({
          block: "nearest"
        });
      });
    }
    function refreshOptions(ed, typed) {
      var value = ed.input.value.trim();
      ed.options = ed.isEnum || typed && value ? opts.suggest(ed.col, typed ? value : "") : [];
      if (ed.menu) ed.menu.remove();
      ed.menu = null;
      ed.active = -1;
      if (!ed.options.length) return;
      ed.menu = el("div", {
        class: "cell-menu",
        role: "listbox"
      });
      ed.options.forEach(function(option) {
        var node = el("div", {
          class: "cell-menu__item",
          role: "option"
        }, [ text(option) ]);
        node.addEventListener("mousedown", function(e) {
          e.preventDefault();
          ed.active = ed.options.indexOf(option);
          if (finishEdit(true, true)) container.focus({
            preventScroll: true
          });
        });
        ed.menu.appendChild(node);
      });
      ed.menu.style.minWidth = ed.td.offsetWidth + "px";
      document.body.appendChild(ed.menu);
      PH.popover.position(ed.menu, ed.td, {
        margin: 6,
        gap: 4,
        align: "end"
      });
      if (ed.isEnum) setOption(ed, typed ? value ? 0 : -1 : ed.options.indexOf(ed.original));
    }
    function startEdit(rowIndex, col, seed) {
      finishEdit(true);
      var row = state.rows[rowIndex];
      var td = cellAt(rowIndex, col);
      if (!td || !canEdit(row, col)) return false;
      var input = el("input", {
        class: "cell-editor",
        type: "text",
        autocomplete: "off",
        spellcheck: "false",
        "aria-label": cfg.COLUMN_LABELS[col] || col
      });
      if (cfg.isNumericColumn(col)) {
        input.setAttribute("inputmode", "decimal");
        input.dir = "ltr";
      }
      var ed = {
        rowIndex,
        col,
        row,
        td,
        input,
        original: opts.editValue(row, col),
        isEnum: !!cfg.DIMENSIONS[col],
        content: Array.prototype.slice.call(td.childNodes),
        options: [],
        active: -1,
        menu: null
      };
      input.value = seed === undefined ? ed.original : seed;
      td.classList.add("cell--editing");
      td.replaceChildren(input);
      editing = ed;
      input.focus({
        preventScroll: true
      });
      if (seed === undefined) input.select();
      refreshOptions(ed, seed !== undefined);
      input.addEventListener("input", function() {
        td.classList.remove("cell--invalid");
        refreshOptions(ed, true);
      });
      input.addEventListener("blur", function() {
        if (editing === ed) finishEdit(true);
      });
      input.addEventListener("keydown", function(e) {
        if (e.isComposing) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finishEdit(false);
          container.focus({
            preventScroll: true
          });
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (finishEdit(true, true)) stepRow(e.shiftKey ? -1 : 1);
        } else if (e.key === "Tab") {
          e.preventDefault();
          if (finishEdit(true, true)) stepCell(e.shiftKey ? -1 : 1);
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          var step = e.key === "ArrowDown" ? 1 : -1;
          if (ed.menu) setOption(ed, Math.max(0, Math.min(ed.options.length - 1, ed.active + step))); else if (finishEdit(true, true)) stepRow(step);
        }
      });
      return true;
    }
    function finishEdit(save, fromKeyboard) {
      var ed = editing;
      if (!ed) return true;
      var value = fromKeyboard && ed.active >= 0 ? ed.options[ed.active] : ed.input.value.trim();
      var changed = save && value !== ed.original;
      var error = changed ? opts.checkCell(ed.col, value) : "";
      if (error) toast(error);
      if (error && fromKeyboard) {
        ed.td.classList.add("cell--invalid");
        return false;
      }
      editing = null;
      if (ed.menu) ed.menu.remove();
      ed.td.classList.remove("cell--editing", "cell--invalid");
      ed.td.replaceChildren.apply(ed.td, ed.content);
      if (changed && !error) writeCell(ed.row, ed.rowIndex, ed.col, value);
      return true;
    }
    function writeCell(row, rowIndex, col, value) {
      opts.onCellEdit(row, col, value);
      var td = cellAt(indexOfKey(rowKey(row), rowIndex), col);
      if (!td) return;
      td.classList.add("cell--saved");
      td.addEventListener("animationend", function() {
        td.classList.remove("cell--saved");
      }, {
        once: true
      });
    }
    function stepRow(step) {
      var sel = state.selection;
      if (sel) setSelection(nextDataIndex(sel.rowIndex, step), sel.column, true);
    }
    function stepCell(step) {
      var sel = state.selection;
      if (!sel) return;
      var row = sel.rowIndex;
      var col = state.columns.indexOf(sel.column);
      for (var n = 0; n < state.columns.length * 2; n++) {
        col += step;
        if (col < 0 || col >= state.columns.length) {
          var nextRow = nextDataIndex(row, step);
          if (nextRow === row) break;
          row = nextRow;
          col = step > 0 ? 0 : state.columns.length - 1;
        }
        if (canEdit(state.rows[row], state.columns[col])) {
          setSelection(row, state.columns[col], true);
          return;
        }
      }
      container.focus({
        preventScroll: true
      });
    }
    tbody.addEventListener("dblclick", function(e) {
      var td = e.target.closest("td[data-col]");
      if (!td || editing || e.target.closest("button")) return;
      var row = state.rows[Number(td.dataset.rowIndex)];
      if (!canEdit(row, td.dataset.col)) activateRow(row, td.dataset.col);
    });
    tbody.addEventListener("mousedown", function(e) {
      if (e.button !== 0 || e.target.closest(".cell-editor")) return;
      if (e.target.closest("button")) {
        e.preventDefault();
        return;
      }
      var td = e.target.closest("td[data-col]");
      if (!td) return;
      e.preventDefault();
      var index = Number(td.dataset.rowIndex);
      var col = td.dataset.col;
      var sel = state.selection;
      var again = !editing && sel && sel.rowIndex === index && sel.column === col && document.activeElement === container;
      var key = rowKey(state.rows[index]);
      finishEdit(true);
      container.focus({
        preventScroll: true
      });
      if (key !== null) index = indexOfKey(key, index);
      if (index === -1) return;
      setSelection(index, col, false);
      if (again) startEdit(index, col);
    });
    function setSelection(rowIndex, col, scrollIntoView) {
      state.selection = {
        rowIndex,
        key: rowKey(state.rows[rowIndex]),
        column: col
      };
      if (scrollIntoView) {
        var top = rowIndex * ROW_H;
        var viewH = scroller.clientHeight;
        if (top < scroller.scrollTop) scroller.scrollTop = top; else if (top + ROW_H > scroller.scrollTop + viewH) scroller.scrollTop = top + ROW_H - viewH;
        renderWindow(false);
      }
      paintSelection();
      if (scrollIntoView && paintedCell) {
        var cell = paintedCell.getBoundingClientRect();
        var left = scroller.getBoundingClientRect().left + scroller.clientLeft;
        var right = left + scroller.clientWidth;
        var nameAt = state.columns.indexOf("name");
        if (nameAt !== -1 && state.columns.indexOf(col) > nameAt) right -= cellAt(rowIndex, "name").offsetWidth;
        if (col !== "name") {
          if (cell.left < left) scroller.scrollLeft -= left - cell.left; else if (cell.right > right) scroller.scrollLeft += cell.right - right;
        }
      }
      container.focus({
        preventScroll: true
      });
      if (opts.onSelect) opts.onSelect(state.rows[rowIndex]);
    }
    tbody.addEventListener("click", function(e) {
      var edit = e.target.closest('.edit-row');
      if (edit) {
        finishEdit(true);
        var openIndex = Number(edit.closest("td").dataset.rowIndex);
        setSelection(openIndex, "id", false);
        opts.onRowOpen(state.rows[openIndex]);
        return;
      }
      var deleteBtn = e.target.closest && e.target.closest("[data-row-delete]");
      if (deleteBtn) {
        e.stopPropagation();
        finishEdit(true);
        var deleteTd = deleteBtn.closest("td[data-row-index]");
        if (deleteTd && opts.onRowDelete) {
          var delRow = state.rows[Number(deleteTd.getAttribute("data-row-index"))];
          if (delRow) opts.onRowDelete(delRow);
        }
      }
    });
    function selectionText() {
      var sel = state.selection;
      if (!sel || editing) return null;
      var row = state.rows[sel.rowIndex];
      return canEdit(row, sel.column) ? opts.editValue(row, sel.column) : formatCell(row[sel.column], sel.column);
    }
    function handleCopy(e) {
      var value = document.activeElement === container ? selectionText() : null;
      if (value === null) return;
      e.preventDefault();
      e.clipboardData.setData("text/plain", value);
    }
    function handlePaste(e) {
      var sel = state.selection;
      if (!sel || document.activeElement !== container || !canEdit(state.rows[sel.rowIndex], sel.column)) return;
      var value = e.clipboardData.getData("text").trim();
      if (!value || /[\t\n]/.test(value)) return;
      e.preventDefault();
      e.stopPropagation();
      var error = opts.checkCell(sel.column, value);
      if (error) toast(error); else writeCell(state.rows[sel.rowIndex], sel.rowIndex, sel.column, value);
    }
    container.addEventListener("copy", handleCopy);
    container.addEventListener("paste", handlePaste);
    var rafPending = false;
    scroller.addEventListener("scroll", function() {
      headerWrap.scrollLeft = scroller.scrollLeft;
      if (rafPending) return;
      rafPending = true;
      window.requestAnimationFrame(function() {
        rafPending = false;
        if (editing) {
          var editTop = editing.rowIndex * ROW_H;
          if (editing.menu || editTop < scroller.scrollTop - ROW_H || editTop > scroller.scrollTop + scroller.clientHeight) finishEdit(true);
        }
        renderWindow(false);
      });
    }, {
      passive: true
    });
    function nextDataIndex(from, step) {
      var i = from + step;
      while (i >= 0 && i < state.rows.length) {
        if (state.rowKind(state.rows[i], i) !== "page-break") return i;
        i += step;
      }
      return from;
    }
    function handleKeys(e) {
      if (e.target !== container && e.target.closest("input, textarea, button, .grid-header")) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        if (state.selection && state.selection.column) doFill(state.selection.column, e.shiftKey ? "up" : "down");
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var sel = state.selection;
      if (!sel) return;
      var colIdx = state.columns.indexOf(sel.column);
      if (colIdx === -1) return;
      var selRow = state.rows[sel.rowIndex];
      var editable = canEdit(selRow, sel.column);
      if (e.key === "Tab" && opts.canEdit) {
        e.preventDefault();
        stepCell(e.shiftKey ? -1 : 1);
        return;
      }
      if (editable && (e.key === "Enter" || e.key === "F2")) {
        e.preventDefault();
        setSelection(sel.rowIndex, sel.column, true);
        startEdit(sel.rowIndex, sel.column);
        return;
      }
      if (editable && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        if (opts.editValue(selRow, sel.column) !== "") writeCell(selRow, sel.rowIndex, sel.column, "");
        return;
      }
      if (editable && e.key.length === 1 && e.key !== " ") {
        e.preventDefault();
        setSelection(sel.rowIndex, sel.column, true);
        startEdit(sel.rowIndex, sel.column, e.key);
        return;
      }
      var rtl = getComputedStyle(root).direction === "rtl";
      var handled = true;
      if (e.key === "ArrowDown") setSelection(nextDataIndex(sel.rowIndex, 1), sel.column, true); else if (e.key === "ArrowUp") setSelection(nextDataIndex(sel.rowIndex, -1), sel.column, true); else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        var forward = e.key === "ArrowLeft" === rtl;
        var nextCol = Math.max(0, Math.min(state.columns.length - 1, colIdx + (forward ? 1 : -1)));
        setSelection(sel.rowIndex, state.columns[nextCol], true);
      } else if (e.key === "Home") setSelection(nextDataIndex(-1, 1), sel.column, true); else if (e.key === "End") setSelection(nextDataIndex(state.rows.length, -1), sel.column, true); else if (e.key === "PageDown" || e.key === "PageUp") {
        var jump = Math.max(1, Math.floor(scroller.clientHeight / ROW_H) - 1) * (e.key === "PageDown" ? 1 : -1);
        var target = Math.max(0, Math.min(state.rows.length - 1, sel.rowIndex + jump));
        if (state.rowKind(state.rows[target], target) === "page-break") target = nextDataIndex(target, jump > 0 ? 1 : -1);
        setSelection(target, sel.column, true);
      } else if (e.key === "Enter") activateRow(selRow, sel.column); else if (e.key === "Escape") {
        state.selection = null;
        paintSelection();
      } else handled = false;
      if (handled) e.preventDefault();
    }
    container.addEventListener("keydown", handleKeys);
    function syncHeaderGutter() {
      var sbw = scroller.offsetWidth - scroller.clientWidth;
      headerWrap.style.paddingInlineEnd = (sbw > 0 ? sbw : 0) + "px";
      renderWindow(false);
    }
    window.requestAnimationFrame(syncHeaderGutter);
    window.addEventListener("resize", syncHeaderGutter);
    function focusRow(key, col, edit) {
      var index = indexOfKey(key, 0);
      if (index === -1) return false;
      var column = state.columns.indexOf(col) !== -1 ? col : state.columns.filter(function(c) {
        return canEdit(state.rows[index], c);
      })[0] || state.columns[0];
      scroller.scrollTop = Math.max(0, index * ROW_H - scroller.clientHeight / 2 + ROW_H);
      renderWindow(false);
      setSelection(index, column, true);
      if (edit) startEdit(index, column);
      return true;
    }
    return {
      setRows,
      focusRow,
      stepRow,
      destroy: function() {
        finishEdit(false);
        container.removeEventListener("copy", handleCopy);
        container.removeEventListener("paste", handlePaste);
        closeFillMenu();
        closeFilterMenu();
        container.removeEventListener("keydown", handleKeys);
        window.removeEventListener("resize", syncHeaderGutter);
      }
    };
  }
  return {
    createTable,
    formatCell
  };
}();
