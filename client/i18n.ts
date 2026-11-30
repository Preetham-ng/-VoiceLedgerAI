export type UiLang = "en" | "hi" | "kn";

export interface Translations {
  appName: string;
  demoBanner: string;
  demoFooter: string;
  openVoiceEntry: string;
  newSale: string;
  nav: {
    dashboard: string;
    voice: string;
    sales: string;
    inventory: string;
    customers: string;
    udhaar: string;
    restocking: string;
    expenses: string;
    reports: string;
  };
  dashboard: {
    todaySales: string;
    sevenDayTotal: string;
    todayNetProfit: string;
    gross: string;
    exp: string;
    pendingUdhaar: string;
    collected7d: string;
    lowStockAlerts: string;
    itemsSuffix: string;
    reviewRestock: string;
    chartTitle: string;
    chartSubtitle: string;
    legendSales: string;
    legendProfit: string;
    noDailySales: string;
    paymentMixTitle: string;
    paymentMixSubtitle: string;
    cashCollected: string;
    upiCollected: string;
    udhaarAdded: string;
    udhaarRecovered: string;
    recommendedActions: string;
    recentLedger: string;
    recentLedgerSubtitle: string;
    viewAllSales: string;
    type: string;
    customerNote: string;
    mode: string;
    total: string;
    paid: string;
    udhaar: string;
    time: string;
    noTransactions: string;
  };
  voice: {
    title: string;
    subtitle: string;
    placeholder: string;
    speak: string;
    listening: string;
    parseCommand: string;
    parsing: string;
    quickSamples: string;
    readAloud: string;
    discard: string;
    confirmSave: string;
    saving: string;
    confirmRepayment: string;
    confirmExpense: string;
    confirmPriceUpdate: string;
    customerName: string;
    paymentMode: string;
    paidAmount: string;
    catalogProduct: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
    stock: string;
  };
  sales: {
    newSaleTitle: string;
    newSaleSubtitle: string;
    addItem: string;
    paymentMode: string;
    customer: string;
    required: string;
    optional: string;
    paidNow: string;
    note: string;
    saleTotal: string;
    completeSale: string;
    recording: string;
    historyTitle: string;
    searchPlaceholder: string;
    all: string;
    billNo: string;
    items: string;
    estProfit: string;
    date: string;
    noMatching: string;
  };
  inventory: {
    searchPlaceholder: string;
    lowStockOnly: string;
    addProduct: string;
    addFormTitle: string;
    productAliases: string;
    category: string;
    cost: string;
    selling: string;
    margin: string;
    stock: string;
    status: string;
    actions: string;
    inStock: string;
    lowStock: string;
    editPrice: string;
    addFiveStock: string;
    saveProduct: string;
    cancel: string;
    update: string;
    noMatches: string;
  };
  customers: {
    searchPlaceholder: string;
    addCustomer: string;
    registerTitle: string;
    nameLabel: string;
    phoneLabel: string;
    saveCustomer: string;
    cancel: string;
    customerCol: string;
    pendingUdhaarCol: string;
    pendingBalance: string;
    collectRepayment: string;
    khataHistory: string;
    selectPrompt: string;
    noEntries: string;
    repayment: string;
    udhaarAdded: string;
    entryCol: string;
    noteCol: string;
    amountCol: string;
    balanceAfterCol: string;
    timeCol: string;
  };
  udhaar: {
    recordTitle: string;
    totalReceivablePrefix: string;
    customersSuffix: string;
    customerLabel: string;
    selectCustomer: string;
    amountLabel: string;
    paymentMode: string;
    noteLabel: string;
    fillFull: string;
    recordBtn: string;
    recording: string;
    queueTitle: string;
    queueSubtitle: string;
    phoneCol: string;
    dueAmountCol: string;
    actionCol: string;
    collect: string;
    allSettled: string;
    ledgerTitle: string;
    ledgerSubtitle: string;
    modeNoteCol: string;
    noEntries: string;
  };
  restocking: {
    title: string;
    subtitle: string;
    autoFillPrefix: string;
    lowStockSuffix: string;
    addRow: string;
    paymentMode: string;
    supplierNote: string;
    purchaseCost: string;
    commitRestock: string;
    saving: string;
    historyTitle: string;
    itemsAddedCol: string;
    modeNoteCol: string;
    totalCostCol: string;
    dateCol: string;
    noHistory: string;
  };
  expenses: {
    title: string;
    subtitle: string;
    descriptionLabel: string;
    categoryLabel: string;
    amountLabel: string;
    modeLabel: string;
    recordBtn: string;
    saving: string;
    ledgerTitle: string;
    showingPrefix: string;
    entriesLabel: string;
    totalLabel: string;
    all: string;
    titleCol: string;
    timeCol: string;
    noExpenses: string;
  };
  reports: {
    today: string;
    last7Days: string;
    last30Days: string;
    exportTxCsv: string;
    exportInvCsv: string;
    exportUdhaarCsv: string;
    periodSales: string;
    grossProfit: string;
    operatingExpenses: string;
    netProfit: string;
    dailyPnlTitle: string;
    dateCol: string;
    salesRevCol: string;
    bestSellersTitle: string;
    productCol: string;
    qtySoldCol: string;
    revenueCol: string;
    profitCol: string;
    reorderReportTitle: string;
    remainingCol: string;
    thresholdCol: string;
    suggestedOrderCol: string;
    allHealthy: string;
    backendNoteTitle: string;
    backendNoteBody: string;
    resetDemoBtn: string;
    confirmReset: string;
    cancel: string;
  };
}

export const TRANSLATIONS: Record<UiLang, Translations> = {
  en: {
    appName: "VoiceLedger AI",
    demoBanner: "Connected via Vite /api proxy · Python FastAPI + SQLite (127.0.0.1:8000)",
    demoFooter: "Python FastAPI + SQLite Backend (/api)",
    openVoiceEntry: "Open Voice Entry",
    newSale: "New Sale",
    nav: {
      dashboard: "Dashboard",
      voice: "Voice Assistant",
      sales: "Sales",
      inventory: "Inventory",
      customers: "Customers",
      udhaar: "Udhaar & Repayments",
      restocking: "Restocking",
      expenses: "Expenses",
      reports: "Reports",
    },
    dashboard: {
      todaySales: "Today's Sales",
      sevenDayTotal: "7-day total",
      todayNetProfit: "Today's Net Profit",
      gross: "Gross",
      exp: "Exp",
      pendingUdhaar: "Pending Udhaar",
      collected7d: "Collected (7d)",
      lowStockAlerts: "Low Stock Alerts",
      itemsSuffix: "items",
      reviewRestock: "Review restock queue",
      chartTitle: "7-Day Sales & Net Profit",
      chartSubtitle: "Daily counter revenue alongside net profit after expenses",
      legendSales: "Teal: Sales Revenue",
      legendProfit: "Emerald: Net Profit",
      noDailySales: "No daily sales recorded in the selected window yet.",
      paymentMixTitle: "Payment Mix & Priorities",
      paymentMixSubtitle: "7-day counter collections and next shop actions",
      cashCollected: "Cash Collected",
      upiCollected: "UPI / PhonePe / GPay",
      udhaarAdded: "Udhaar Added",
      udhaarRecovered: "Udhaar Recovered",
      recommendedActions: "Recommended Actions",
      recentLedger: "Recent Counter Ledger",
      recentLedgerSubtitle: "Latest sales, repayments, and restock entries",
      viewAllSales: "View all sales",
      type: "Type",
      customerNote: "Customer / Note",
      mode: "Mode",
      total: "Total",
      paid: "Paid",
      udhaar: "Udhaar",
      time: "Time",
      noTransactions: "No transactions logged yet.",
    },
    voice: {
      title: "Multilingual Kirana Voice Parser",
      subtitle:
        "Supports English, Hinglish, Hindi (Devanagari), and Kannada / Kanglish commands with mandatory confirmation before saving.",
      placeholder:
        "Speak or type e.g. Ramesh ko 2 kilo chawal aur 1 litre tel diya, 150 UPI diya baaki udhaar",
      speak: "Speak",
      listening: "Listening...",
      parseCommand: "Parse Command",
      parsing: "Parsing...",
      quickSamples: "Quick sample commands",
      readAloud: "Read Aloud",
      discard: "Discard",
      confirmSave: "Confirm & Save",
      saving: "Saving...",
      confirmRepayment: "Confirm Repayment",
      confirmExpense: "Confirm Expense",
      confirmPriceUpdate: "Confirm Price Update",
      customerName: "Customer Name",
      paymentMode: "Payment Mode",
      paidAmount: "Paid Amount (₹)",
      catalogProduct: "Catalog Product",
      quantity: "Quantity",
      unitPrice: "Unit Price",
      lineTotal: "Line Total",
      stock: "Stock",
    },
    sales: {
      newSaleTitle: "New Counter Sale",
      newSaleSubtitle:
        "Authoritative selling prices are enforced from inventory with atomic stock deduction.",
      addItem: "Add Item",
      paymentMode: "Payment Mode",
      customer: "Customer",
      required: "(Required)",
      optional: "(Optional)",
      paidNow: "Paid Now (₹)",
      note: "Note",
      saleTotal: "Sale Total",
      completeSale: "Complete Sale",
      recording: "Recording...",
      historyTitle: "Sales History",
      searchPlaceholder: "Search customer or item...",
      all: "ALL",
      billNo: "Bill #",
      items: "Items",
      estProfit: "Est. Profit",
      date: "Date",
      noMatching: "No matching sales found.",
    },
    inventory: {
      searchPlaceholder: "Search item or Hindi/Kannada alias...",
      lowStockOnly: "Low Stock Only",
      addProduct: "Add Product",
      addFormTitle: "Add New Kirana Product",
      productAliases: "Product & Voice Aliases",
      category: "Category",
      cost: "Cost",
      selling: "Selling",
      margin: "Margin",
      stock: "Stock",
      status: "Status",
      actions: "Actions",
      inStock: "In Stock",
      lowStock: "Low Stock",
      editPrice: "Edit Price",
      addFiveStock: "+5 Stock",
      saveProduct: "Save Product",
      cancel: "Cancel",
      update: "Update",
      noMatches: "No products match your filter.",
    },
    customers: {
      searchPlaceholder: "Search customer name or phone...",
      addCustomer: "Add Customer",
      registerTitle: "Register Customer",
      nameLabel: "Customer Name",
      phoneLabel: "Phone Number",
      saveCustomer: "Save Customer",
      cancel: "Cancel",
      customerCol: "Customer",
      pendingUdhaarCol: "Pending Udhaar",
      pendingBalance: "Pending Balance",
      collectRepayment: "Collect repayment",
      khataHistory: "Udhaar Ledger History",
      selectPrompt: "Select a customer to view their Khata ledger.",
      noEntries: "No credit or repayment entries for this customer.",
      repayment: "Repayment",
      udhaarAdded: "Udhaar Added",
      entryCol: "Entry",
      noteCol: "Note",
      amountCol: "Amount",
      balanceAfterCol: "Balance After",
      timeCol: "Time",
    },
    udhaar: {
      recordTitle: "Record Udhaar Repayment",
      totalReceivablePrefix: "Total receivable across",
      customersSuffix: "customers",
      customerLabel: "Customer",
      selectCustomer: "Select customer with due...",
      amountLabel: "Amount (₹)",
      paymentMode: "Payment Mode",
      noteLabel: "Note",
      fillFull: "Fill full balance",
      recordBtn: "Record Repayment",
      recording: "Recording...",
      queueTitle: "Pending Dues Queue",
      queueSubtitle: "Customers with outstanding Udhaar sorted by balance",
      phoneCol: "Phone",
      dueAmountCol: "Due Amount",
      actionCol: "Action",
      collect: "Collect",
      allSettled: "All customer accounts are settled.",
      ledgerTitle: "Chronological Udhaar Ledger",
      ledgerSubtitle: "Complete audit trail of credit added and repayments collected",
      modeNoteCol: "Mode / Note",
      noEntries: "No Udhaar ledger entries recorded yet.",
    },
    restocking: {
      title: "Wholesale Stock Intake",
      subtitle:
        "Adds purchased quantities to inventory and optionally updates cost price without altering selling price.",
      autoFillPrefix: "Auto-fill",
      lowStockSuffix: "Low-Stock Items",
      addRow: "Add Row",
      paymentMode: "Payment Mode",
      supplierNote: "Supplier / Mandi Note",
      purchaseCost: "Purchase Cost",
      commitRestock: "Commit Restock",
      saving: "Saving...",
      historyTitle: "Restock History",
      itemsAddedCol: "Items Added",
      modeNoteCol: "Mode / Note",
      totalCostCol: "Total Cost",
      dateCol: "Date",
      noHistory: "No restock transactions yet.",
    },
    expenses: {
      title: "Log Shop Operating Expense",
      subtitle:
        "Track electricity, rent, transport/hamali, and daily shop upkeep separately from inventory stock.",
      descriptionLabel: "Expense Description",
      categoryLabel: "Category",
      amountLabel: "Amount (₹)",
      modeLabel: "Mode",
      recordBtn: "Record Expense",
      saving: "Saving...",
      ledgerTitle: "Expenses Ledger",
      showingPrefix: "Showing",
      entriesLabel: "entries",
      totalLabel: "Total",
      all: "ALL",
      titleCol: "Title",
      timeCol: "Time",
      noExpenses: "No expenses recorded for this category.",
    },
    reports: {
      today: "Today",
      last7Days: "Last 7 Days",
      last30Days: "Last 30 Days",
      exportTxCsv: "Export Transactions CSV",
      exportInvCsv: "Export Inventory CSV",
      exportUdhaarCsv: "Export Udhaar CSV",
      periodSales: "Period Sales",
      grossProfit: "Gross Profit",
      operatingExpenses: "Operating Expenses",
      netProfit: "Net Profit",
      dailyPnlTitle: "Daily P&L Breakdown",
      dateCol: "Date",
      salesRevCol: "Sales Revenue",
      bestSellersTitle: "Best Selling Products",
      productCol: "Product",
      qtySoldCol: "Qty Sold",
      revenueCol: "Revenue",
      profitCol: "Profit",
      reorderReportTitle: "Suggested Reorder Report",
      remainingCol: "Remaining",
      thresholdCol: "Threshold",
      suggestedOrderCol: "Suggested Order",
      allHealthy: "All items are above low-stock thresholds.",
      backendNoteTitle: "Python FastAPI & SQLite Connection",
      backendNoteBody:
        "All frontend /api requests proxy to Python FastAPI + SQLite on http://127.0.0.1:8000 (or VITE_API_TARGET), covering dashboard summary, growth insights, products, customers, Udhaar ledger, transactions, expenses, voice parse, sales, repayments, and restocking.",
      resetDemoBtn: "Reset Demo Data",
      confirmReset: "Confirm Reset",
      cancel: "Cancel",
    },
  },
  hi: {
    appName: "VoiceLedger AI",
    demoBanner: "Vite /api प्रॉक्सी से कनेक्टेड · Python FastAPI + SQLite (127.0.0.1:8000)",
    demoFooter: "Python FastAPI + SQLite बैकएंड (/api)",
    openVoiceEntry: "वॉइस एंट्री खोलें",
    newSale: "नई बिक्री",
    nav: {
      dashboard: "डैशबोर्ड",
      voice: "वॉइस असिस्टेंट",
      sales: "बिक्री",
      inventory: "इन्वेंटरी",
      customers: "ग्राहक",
      udhaar: "उधार व वसूली",
      restocking: "रीस्टॉकिंग",
      expenses: "खर्च",
      reports: "रिपोर्ट्स",
    },
    dashboard: {
      todaySales: "आज की बिक्री",
      sevenDayTotal: "7 दिन कुल",
      todayNetProfit: "आज का शुद्ध लाभ",
      gross: "सकल",
      exp: "खर्च",
      pendingUdhaar: "बकाया उधार",
      collected7d: "वसूली (7 दिन)",
      lowStockAlerts: "कम स्टॉक अलर्ट",
      itemsSuffix: "आइटम",
      reviewRestock: "रीस्टॉक देखें",
      chartTitle: "7 दिन की बिक्री और शुद्ध लाभ",
      chartSubtitle: "दैनिक बिक्री और खर्च के बाद शुद्ध मुनाफा",
      legendSales: "टील: बिक्री राजस्व",
      legendProfit: "हरा: शुद्ध लाभ",
      noDailySales: "चयनित अवधि में अभी कोई बिक्री दर्ज नहीं है।",
      paymentMixTitle: "भुगतान विवरण व प्राथमिकताएं",
      paymentMixSubtitle: "7 दिन की वसूली और अगले कदम",
      cashCollected: "नकद प्राप्त",
      upiCollected: "UPI / PhonePe / GPay",
      udhaarAdded: "नया उधार जोड़ा गया",
      udhaarRecovered: "उधार वसूली",
      recommendedActions: "सुझाए गए कदम",
      recentLedger: "हालिया काउंटर खाता",
      recentLedgerSubtitle: "ताज़ा बिक्री, वसूली और रीस्टॉक प्रविष्टियाँ",
      viewAllSales: "सभी बिक्री देखें",
      type: "प्रकार",
      customerNote: "ग्राहक / नोट",
      mode: "माध्यम",
      total: "कुल",
      paid: "भुगतान",
      udhaar: "उधार",
      time: "समय",
      noTransactions: "अभी तक कोई लेन-देन नहीं है।",
    },
    voice: {
      title: "बहुभाषी किराना वॉइस पार्सर",
      subtitle:
        "अंग्रेज़ी, हिंग्लिश, हिंदी (देवनागरी) और कन्नड़ कमांड समझता है और सेव करने से पहले पुष्टि लेता है।",
      placeholder:
        "बोलें या लिखें: रमेश को 2 किलो चावल और 1 लीटर तेल दिया, 150 UPI दिया बाकी उधार",
      speak: "बोलें",
      listening: "सुन रहे हैं...",
      parseCommand: "कमांड समझें",
      parsing: "प्रोसेसिंग...",
      quickSamples: "त्वरित उदाहरण कमांड",
      readAloud: "सुनें",
      discard: "रद्द करें",
      confirmSave: "पुष्टि करें व सेव करें",
      saving: "सेव हो रहा है...",
      confirmRepayment: "भुगतान सेव करें",
      confirmExpense: "खर्च सेव करें",
      confirmPriceUpdate: "कीमत अपडेट करें",
      customerName: "ग्राहक का नाम",
      paymentMode: "भुगतान माध्यम",
      paidAmount: "प्राप्त राशि (₹)",
      catalogProduct: "कैटलॉग आइटम",
      quantity: "मात्रा",
      unitPrice: "इकाई दर",
      lineTotal: "कुल",
      stock: "स्टॉक",
    },
    sales: {
      newSaleTitle: "नई काउंटर बिक्री",
      newSaleSubtitle: "इन्वेंटरी से सटीक बिक्री मूल्य और ऑटोमैटिक स्टॉक कटौती।",
      addItem: "आइटम जोड़ें",
      paymentMode: "भुगतान माध्यम",
      customer: "ग्राहक",
      required: "(अनिवार्य)",
      optional: "(वैकल्पिक)",
      paidNow: "अभी भुगतान (₹)",
      note: "नोट",
      saleTotal: "कुल बिल",
      completeSale: "बिक्री दर्ज करें",
      recording: "दर्ज हो रहा है...",
      historyTitle: "बिक्री इतिहास",
      searchPlaceholder: "ग्राहक या आइटम खोजें...",
      all: "सभी",
      billNo: "बिल #",
      items: "आइटम",
      estProfit: "अनुमानित लाभ",
      date: "तारीख",
      noMatching: "कोई बिक्री नहीं मिली।",
    },
    inventory: {
      searchPlaceholder: "आइटम या हिंदी/कन्नड़ नाम खोजें...",
      lowStockOnly: "केवल कम स्टॉक",
      addProduct: "प्रोडक्ट जोड़ें",
      addFormTitle: "नया किराना प्रोडक्ट जोड़ें",
      productAliases: "प्रोडक्ट और वॉइस नाम",
      category: "श्रेणी",
      cost: "खरीद दर",
      selling: "बिक्री दर",
      margin: "मार्जिन",
      stock: "स्टॉक",
      status: "स्थिति",
      actions: "कार्रवाई",
      inStock: "स्टॉक में",
      lowStock: "कम स्टॉक",
      editPrice: "दर बदलें",
      addFiveStock: "+5 स्टॉक",
      saveProduct: "प्रोडक्ट सेव करें",
      cancel: "रद्द करें",
      update: "अपडेट",
      noMatches: "फ़िल्टर से मेल खाने वाला कोई आइटम नहीं।",
    },
    customers: {
      searchPlaceholder: "ग्राहक का नाम या फोन खोजें...",
      addCustomer: "ग्राहक जोड़ें",
      registerTitle: "नया ग्राहक पंजीकृत करें",
      nameLabel: "ग्राहक का नाम",
      phoneLabel: "फोन नंबर",
      saveCustomer: "ग्राहक सेव करें",
      cancel: "रद्द करें",
      customerCol: "ग्राहक",
      pendingUdhaarCol: "बकाया उधार",
      pendingBalance: "बकाया शेष",
      collectRepayment: "उधार वसूलें",
      khataHistory: "उधार खाता इतिहास",
      selectPrompt: "खाता देखने के लिए ग्राहक चुनें।",
      noEntries: "इस ग्राहक के लिए कोई उधार प्रविष्टि नहीं है।",
      repayment: "भुगतान प्राप्त",
      udhaarAdded: "उधार जोड़ा गया",
      entryCol: "प्रविष्टि",
      noteCol: "विवरण",
      amountCol: "राशि",
      balanceAfterCol: "शेष राशि",
      timeCol: "समय",
    },
    udhaar: {
      recordTitle: "उधार वसूली दर्ज करें",
      totalReceivablePrefix: "कुल बकाया",
      customersSuffix: "ग्राहकों से",
      customerLabel: "ग्राहक",
      selectCustomer: "बकाया वाला ग्राहक चुनें...",
      amountLabel: "राशि (₹)",
      paymentMode: "भुगतान माध्यम",
      noteLabel: "नोट",
      fillFull: "पूरा बकाया भरें",
      recordBtn: "वसूली दर्ज करें",
      recording: "दर्ज हो रहा है...",
      queueTitle: "बकाया उधार सूची",
      queueSubtitle: "बकाया राशि के अनुसार ग्राहक सूची",
      phoneCol: "फोन",
      dueAmountCol: "बकाया राशि",
      actionCol: "कार्रवाई",
      collect: "वसूलें",
      allSettled: "सभी ग्राहकों का खाता चुकता है।",
      ledgerTitle: "क्रमबद्ध उधार बही",
      ledgerSubtitle: "दिए गए उधार और प्राप्त भुगतान का पूरा विवरण",
      modeNoteCol: "माध्यम / नोट",
      noEntries: "अभी कोई उधार प्रविष्टि नहीं है।",
    },
    restocking: {
      title: "थोक माल आवक (रीस्टॉक)",
      subtitle: "खरीदी गई मात्रा को स्टॉक में जोड़ता है और बिक्री दर बदले बिना खरीद दर अपडेट कर सकता है।",
      autoFillPrefix: "ऑटो-भरें",
      lowStockSuffix: "कम स्टॉक आइटम",
      addRow: "पंक्ति जोड़ें",
      paymentMode: "भुगतान माध्यम",
      supplierNote: "सप्लायर / मंडी नोट",
      purchaseCost: "खरीद लागत",
      commitRestock: "रीस्टॉक सेव करें",
      saving: "सेव हो रहा है...",
      historyTitle: "रीस्टॉक इतिहास",
      itemsAddedCol: "जोड़े गए आइटम",
      modeNoteCol: "माध्यम / नोट",
      totalCostCol: "कुल लागत",
      dateCol: "तारीख",
      noHistory: "अभी कोई रीस्टॉक लेन-देन नहीं है।",
    },
    expenses: {
      title: "दुकान का खर्च दर्ज करें",
      subtitle: "बिजली, किराया, भाड़ा/हमाली और दैनिक खर्च इन्वेंटरी से अलग ट्रैक करें।",
      descriptionLabel: "खर्च विवरण",
      categoryLabel: "श्रेणी",
      amountLabel: "राशि (₹)",
      modeLabel: "माध्यम",
      recordBtn: "खर्च दर्ज करें",
      saving: "सेव हो रहा है...",
      ledgerTitle: "खर्च बही",
      showingPrefix: "दिखा रहे हैं",
      entriesLabel: "प्रविष्टियाँ",
      totalLabel: "कुल",
      all: "सभी",
      titleCol: "विवरण",
      timeCol: "समय",
      noExpenses: "इस श्रेणी में कोई खर्च दर्ज नहीं है।",
    },
    reports: {
      today: "आज",
      last7Days: "पिछले 7 दिन",
      last30Days: "पिछले 30 दिन",
      exportTxCsv: "लेन-देन CSV डाउनलोड",
      exportInvCsv: "इन्वेंटरी CSV डाउनलोड",
      exportUdhaarCsv: "उधार CSV डाउनलोड",
      periodSales: "अवधि बिक्री",
      grossProfit: "सकल लाभ",
      operatingExpenses: "दुकान खर्च",
      netProfit: "शुद्ध लाभ",
      dailyPnlTitle: "दैनिक लाभ-हानि विवरण",
      dateCol: "तारीख",
      salesRevCol: "बिक्री राजस्व",
      bestSellersTitle: "सबसे ज़्यादा बिकने वाले आइटम",
      productCol: "प्रोडक्ट",
      qtySoldCol: "बेची मात्रा",
      revenueCol: "राजस्व",
      profitCol: "लाभ",
      reorderReportTitle: "सुझाई गई रीऑर्डर रिपोर्ट",
      remainingCol: "शेष स्टॉक",
      thresholdCol: "न्यूनतम सीमा",
      suggestedOrderCol: "सुझाया ऑर्डर",
      allHealthy: "सभी आइटम पर्याप्त स्टॉक में हैं।",
      backendNoteTitle: "Python FastAPI और SQLite कनेक्शन",
      backendNoteBody:
        "फ्रंटएंड के सभी /api अनुरोध http://127.0.0.1:8000 (या VITE_API_TARGET) पर Python FastAPI + SQLite को प्रॉक्सी किए जाते हैं, जिसमें डैशबोर्ड, इनसाइट्स, इन्वेंटरी, ग्राहक, उधार, लेन-देन, खर्च और वॉइस पार्स शामिल हैं।",
      resetDemoBtn: "डेमो डेटा रीसेट करें",
      confirmReset: "रीसेट की पुष्टि करें",
      cancel: "रद्द करें",
    },
  },
  kn: {
    appName: "VoiceLedger AI",
    demoBanner: "Vite /api ಪ್ರಾಕ್ಸಿ ಮೂಲಕ ಸಂಪರ್ಕಿತ · Python FastAPI + SQLite (127.0.0.1:8000)",
    demoFooter: "Python FastAPI + SQLite ಬ್ಯಾಕೆಂಡ್ (/api)",
    openVoiceEntry: "ಧ್ವನಿ ನಮೂದು ತೆರೆಯಿರಿ",
    newSale: "ಹೊಸ ಮಾರಾಟ",
    nav: {
      dashboard: "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
      voice: "ಧ್ವನಿ ಸಹಾಯಕ",
      sales: "ಮಾರಾಟ",
      inventory: "ದಾಸ್ತಾನು",
      customers: "ಗ್ರಾಹಕರು",
      udhaar: "ಸಾಲ ಮತ್ತು ಮರುಪಾವತಿ",
      restocking: "ಮರುದಾಸ್ತಾನು",
      expenses: "ವೆಚ್ಚಗಳು",
      reports: "ವರದಿಗಳು",
    },
    dashboard: {
      todaySales: "ಇಂದಿನ ಮಾರಾಟ",
      sevenDayTotal: "7 ದಿನಗಳ ಒಟ್ಟು",
      todayNetProfit: "ಇಂದಿನ ನಿವ್ವಳ ಲಾಭ",
      gross: "ಒಟ್ಟು",
      exp: "ವೆಚ್ಚ",
      pendingUdhaar: "ಬಾಕಿ ಸಾಲ (ಉಧಾರ್)",
      collected7d: "ವಸೂಲಿ (7 ದಿನ)",
      lowStockAlerts: "ಕಡಿಮೆ ದಾಸ್ತಾನು ಎಚ್ಚರಿಕೆ",
      itemsSuffix: "ವಸ್ತುಗಳು",
      reviewRestock: "ಮರುದಾಸ್ತಾನು ಪರಿಶೀಲಿಸಿ",
      chartTitle: "7 ದಿನಗಳ ಮಾರಾಟ ಮತ್ತು ನಿವ್ವಳ ಲಾಭ",
      chartSubtitle: "ದೈನಂದಿನ ಮಾರಾಟ ಆದಾಯ ಮತ್ತು ವೆಚ್ಚದ ನಂತರದ ಲಾಭ",
      legendSales: "ಟೀಲ್: ಮಾರಾಟ ಆದಾಯ",
      legendProfit: "ಹಸಿರು: ನಿವ್ವಳ ಲಾಭ",
      noDailySales: "ಆಯ್ಕೆ ಮಾಡಿದ ಅವಧಿಯಲ್ಲಿ ಯಾವುದೇ ಮಾರಾಟ ದಾಖಲಾಗಿಲ್ಲ.",
      paymentMixTitle: "ಪಾವತಿ ವಿವರ ಮತ್ತು ಆದ್ಯತೆಗಳು",
      paymentMixSubtitle: "7 ದಿನಗಳ ವಸೂಲಿ ಮತ್ತು ಮುಂದಿನ ಕ್ರಮಗಳು",
      cashCollected: "ನಗದು ಸಂಗ್ರಹ",
      upiCollected: "UPI / PhonePe / GPay",
      udhaarAdded: "ಹೊಸ ಸಾಲ ಸೇರಿಸಲಾಗಿದೆ",
      udhaarRecovered: "ಸಾಲ ವಸೂಲಾಗಿದೆ",
      recommendedActions: "ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳು",
      recentLedger: "ಇತ್ತೀಚಿನ ಕೌಂಟರ್ ಖಾತೆ",
      recentLedgerSubtitle: "ಇತ್ತೀಚಿನ ಮಾರಾಟ, ಮರುಪಾವತಿ ಮತ್ತು ದಾಸ್ತಾನು ನಮೂದುಗಳು",
      viewAllSales: "ಎಲ್ಲಾ ಮಾರಾಟ ನೋಡಿ",
      type: "ವಿಧ",
      customerNote: "ಗ್ರಾಹಕ / ಟಿಪ್ಪಣಿ",
      mode: "ವಿಧಾನ",
      total: "ಒಟ್ಟು",
      paid: "ಪಾವತಿ",
      udhaar: "ಸಾಲ",
      time: "ಸಮಯ",
      noTransactions: "ಇನ್ನೂ ಯಾವುದೇ ವಹಿವಾಟು ದಾಖಲಾಗಿಲ್ಲ.",
    },
    voice: {
      title: "ಬಹುಭಾಷಾ ಕಿರಾಣಿ ಧ್ವನಿ ಪಾರ್ಸರ್",
      subtitle:
        "ಇಂಗ್ಲಿಷ್, ಹಿಂಗ್ಲಿಷ್, ಹಿಂದಿ ಮತ್ತು ಕನ್ನಡ / ಕಂಗ್ಲಿಷ್ ಆಜ್ಞೆಗಳನ್ನು ಅರ್ಥಮಾಡಿಕೊಂಡು ಉಳಿಸುವ ಮೊದಲು ದೃಢೀಕರಣ ಕೇಳುತ್ತದೆ.",
      placeholder:
        "ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ: ರಮೇಶ್ ಗೆ 2 ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು 1 ಲೀಟರ್ ಎಣ್ಣೆ ಕೊಡಿ, 150 UPI ಉಳಿದದ್ದು ಸಾಲ",
      speak: "ಮಾತನಾಡಿ",
      listening: "ಕೇಳುತ್ತಿದ್ದೇನೆ...",
      parseCommand: "ಆಜ್ಞೆ ಪರಿಶೀಲಿಸಿ",
      parsing: "ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...",
      quickSamples: "ತ್ವರಿತ ಮಾದರಿ ಆಜ್ಞೆಗಳು",
      readAloud: "ಓದಿ ಹೇಳಿ",
      discard: "ರದ್ದುಮಾಡಿ",
      confirmSave: "ದೃಢೀಕರಿಸಿ ಮತ್ತು ಉಳಿಸಿ",
      saving: "ಉಳಿಸಲಾಗುತ್ತಿದೆ...",
      confirmRepayment: "ಮರುಪಾವತಿ ಉಳಿಸಿ",
      confirmExpense: "ವೆಚ್ಚ ಉಳಿಸಿ",
      confirmPriceUpdate: "ಬೆಲೆ ನವೀಕರಿಸಿ",
      customerName: "ಗ್ರಾಹಕರ ಹೆಸರು",
      paymentMode: "ಪಾವತಿ ವಿಧಾನ",
      paidAmount: "ಪಾವತಿಸಿದ ಮೊತ್ತ (₹)",
      catalogProduct: "ಉತ್ಪನ್ನ",
      quantity: "ಪ್ರಮಾಣ",
      unitPrice: "ಘಟಕ ಬೆಲೆ",
      lineTotal: "ಒಟ್ಟು",
      stock: "ದಾಸ್ತಾನು",
    },
    sales: {
      newSaleTitle: "ಹೊಸ ಕೌಂಟರ್ ಮಾರಾಟ",
      newSaleSubtitle: "ದಾಸ್ತಾನು ಬೆಲೆಯೊಂದಿಗೆ ಸ್ವಯಂಚಾಲಿತ ದಾಸ್ತಾನು ಕಡಿತ.",
      addItem: "ವಸ್ತು ಸೇರಿಸಿ",
      paymentMode: "ಪಾವತಿ ವಿಧಾನ",
      customer: "ಗ್ರಾಹಕ",
      required: "(ಅಗತ್ಯ)",
      optional: "(ಐಚ್ಛಿಕ)",
      paidNow: "ಈಗ ಪಾವತಿ (₹)",
      note: "ಟಿಪ್ಪಣಿ",
      saleTotal: "ಒಟ್ಟು ಮೊತ್ತ",
      completeSale: "ಮಾರಾಟ ಪೂರ್ಣಗೊಳಿಸಿ",
      recording: "ದಾಖಲಾಗುತ್ತಿದೆ...",
      historyTitle: "ಮಾರಾಟ ಇತಿಹಾಸ",
      searchPlaceholder: "ಗ್ರಾಹಕ ಅಥವಾ ವಸ್ತು ಹುಡುಕಿ...",
      all: "ಎಲ್ಲಾ",
      billNo: "ಬಿಲ್ #",
      items: "ವಸ್ತುಗಳು",
      estProfit: "ಅಂದಾಜು ಲಾಭ",
      date: "ದಿನಾಂಕ",
      noMatching: "ಯಾವುದೇ ಮಾರಾಟ ಕಂಡುಬಂದಿಲ್ಲ.",
    },
    inventory: {
      searchPlaceholder: "ವಸ್ತು ಅಥವಾ ಹಿಂದಿ/ಕನ್ನಡ ಹೆಸರು ಹುಡುಕಿ...",
      lowStockOnly: "ಕಡಿಮೆ ದಾಸ್ತಾನು ಮಾತ್ರ",
      addProduct: "ಉತ್ಪನ್ನ ಸೇರಿಸಿ",
      addFormTitle: "ಹೊಸ ಕಿರಾಣಿ ಉತ್ಪನ್ನ ಸೇರಿಸಿ",
      productAliases: "ಉತ್ಪನ್ನ ಮತ್ತು ಧ್ವನಿ ಹೆಸರುಗಳು",
      category: "ವರ್ಗ",
      cost: "ಕೊಳ್ಳುವ ಬೆಲೆ",
      selling: "ಮಾರಾಟ ಬೆಲೆ",
      margin: "ಲಾಭಾಂಶ",
      stock: "ದಾಸ್ತಾನು",
      status: "ಸ್ಥಿತಿ",
      actions: "ಕ್ರಮಗಳು",
      inStock: "ದಾಸ್ತಾನಿದೆ",
      lowStock: "ಕಡಿಮೆ ದಾಸ್ತಾನು",
      editPrice: "ಬೆಲೆ ಬದಲಿಸಿ",
      addFiveStock: "+5 ದಾಸ್ತಾನು",
      saveProduct: "ಉತ್ಪನ್ನ ಉಳಿಸಿ",
      cancel: "ರದ್ದುಮಾಡಿ",
      update: "ನವೀಕರಿಸಿ",
      noMatches: "ಯಾವುದೇ ಉತ್ಪನ್ನ ಕಂಡುಬಂದಿಲ್ಲ.",
    },
    customers: {
      searchPlaceholder: "ಗ್ರಾಹಕರ ಹೆಸರು ಅಥವಾ ಫೋನ್ ಹುಡುಕಿ...",
      addCustomer: "ಗ್ರಾಹಕ ಸೇರಿಸಿ",
      registerTitle: "ಹೊಸ ಗ್ರಾಹಕ ನೋಂದಣಿ",
      nameLabel: "ಗ್ರಾಹಕರ ಹೆಸರು",
      phoneLabel: "ಫೋನ್ ಸಂಖ್ಯೆ",
      saveCustomer: "ಗ್ರಾಹಕ ಉಳಿಸಿ",
      cancel: "ರದ್ದುಮಾಡಿ",
      customerCol: "ಗ್ರಾಹಕ",
      pendingUdhaarCol: "ಬಾಕಿ ಸಾಲ",
      pendingBalance: "ಬಾಕಿ ಮೊತ್ತ",
      collectRepayment: "ಸಾಲ ವಸೂಲಿ ಮಾಡಿ",
      khataHistory: "ಸಾಲ ಖಾತೆ ಇತಿಹಾಸ",
      selectPrompt: "ಖಾತೆ ನೋಡಲು ಗ್ರಾಹಕರನ್ನು ಆಯ್ಕೆಮಾಡಿ.",
      noEntries: "ಈ ಗ್ರಾಹಕರಿಗೆ ಯಾವುದೇ ಸಾಲ ನಮೂದುಗಳಿಲ್ಲ.",
      repayment: "ಮರುಪಾವತಿ",
      udhaarAdded: "ಸಾಲ ಸೇರಿಸಲಾಗಿದೆ",
      entryCol: "ನಮೂದು",
      noteCol: "ಟಿಪ್ಪಣಿ",
      amountCol: "ಮೊತ್ತ",
      balanceAfterCol: "ನಂತರದ ಬಾಕಿ",
      timeCol: "ಸಮಯ",
    },
    udhaar: {
      recordTitle: "ಸಾಲ ಮರುಪಾವತಿ ದಾಖಲಿಸಿ",
      totalReceivablePrefix: "ಒಟ್ಟು ಬರಬೇಕಾದ ಸಾಲ",
      customersSuffix: "ಗ್ರಾಹಕರಿಂದ",
      customerLabel: "ಗ್ರಾಹಕ",
      selectCustomer: "ಬಾಕಿ ಇರುವ ಗ್ರಾಹಕರನ್ನು ಆಯ್ಕೆಮಾಡಿ...",
      amountLabel: "ಮೊತ್ತ (₹)",
      paymentMode: "ಪಾವತಿ ವಿಧಾನ",
      noteLabel: "ಟಿಪ್ಪಣಿ",
      fillFull: "ಪೂರ್ತಿ ಬಾಕಿ ತುಂಬಿರಿ",
      recordBtn: "ಮರುಪಾವತಿ ದಾಖಲಿಸಿ",
      recording: "ದಾಖಲಾಗುತ್ತಿದೆ...",
      queueTitle: "ಬಾಕಿ ಸಾಲದ ಪಟ್ಟಿ",
      queueSubtitle: "ಬಾಕಿ ಮೊತ್ತದ ಆಧಾರದ ಮೇಲೆ ಗ್ರಾಹಕರ ಪಟ್ಟಿ",
      phoneCol: "ಫೋನ್",
      dueAmountCol: "ಬಾಕಿ ಮೊತ್ತ",
      actionCol: "ಕ್ರಮ",
      collect: "ವಸೂಲಿ",
      allSettled: "ಎಲ್ಲಾ ಗ್ರಾಹಕರ ಖಾತೆಗಳು ಚುಕ್ತಾ ಆಗಿವೆ.",
      ledgerTitle: "ಕಾಲಾನುಕ್ರಮ ಸಾಲ ಖಾತೆ",
      ledgerSubtitle: "ಸಾಲ ನೀಡಿದ ಮತ್ತು ಮರುಪಾವತಿ ಪಡೆದ ಸಂಪೂರ್ಣ ವಿವರ",
      modeNoteCol: "ವಿಧಾನ / ಟಿಪ್ಪಣಿ",
      noEntries: "ಇನ್ನೂ ಯಾವುದೇ ಸಾಲ ನಮೂದುಗಳಿಲ್ಲ.",
    },
    restocking: {
      title: "ಸಗಟು ದಾಸ್ತಾನು ಸ್ವೀಕೃತಿ",
      subtitle: "ಖರೀದಿಸಿದ ಪ್ರಮಾಣವನ್ನು ದಾಸ್ತಾನಿಗೆ ಸೇರಿಸುತ್ತದೆ ಮತ್ತು ಮಾರಾಟ ಬೆಲೆ ಬದಲಿಸದೆ ಕೊಳ್ಳುವ ಬೆಲೆ ನವೀಕರಿಸಬಹುದು.",
      autoFillPrefix: "ಸ್ವಯಂ ತುಂಬಿರಿ",
      lowStockSuffix: "ಕಡಿಮೆ ದಾಸ್ತಾನು ವಸ್ತುಗಳು",
      addRow: "ಸಾಲು ಸೇರಿಸಿ",
      paymentMode: "ಪಾವತಿ ವಿಧಾನ",
      supplierNote: "ಪೂರೈಕೆದಾರ / ಮಂಡಿ ಟಿಪ್ಪಣಿ",
      purchaseCost: "ಖರೀದಿ ವೆಚ್ಚ",
      commitRestock: "ಮರುದಾಸ್ತಾನು ಉಳಿಸಿ",
      saving: "ಉಳಿಸಲಾಗುತ್ತಿದೆ...",
      historyTitle: "ಮರುದಾಸ್ತಾನು ಇತಿಹಾಸ",
      itemsAddedCol: "ಸೇರಿಸಿದ ವಸ್ತುಗಳು",
      modeNoteCol: "ವಿಧಾನ / ಟಿಪ್ಪಣಿ",
      totalCostCol: "ಒಟ್ಟು ವೆಚ್ಚ",
      dateCol: "ದಿನಾಂಕ",
      noHistory: "ಇನ್ನೂ ಯಾವುದೇ ಮರುದಾಸ್ತಾನು ವಹಿವಾಟಿಲ್ಲ.",
    },
    expenses: {
      title: "ಅಂಗಡಿ ವೆಚ್ಚ ದಾಖಲಿಸಿ",
      subtitle: "ವಿದ್ಯುತ್, ಬಾಡಿಗೆ, ಸಾಗಣೆ/ಹಮಾಲಿ ಮತ್ತು ದೈನಂದಿನ ವೆಚ್ಚಗಳನ್ನು ದಾಸ್ತಾನಿನಿಂದ ಪ್ರತ್ಯೇಕವಾಗಿ ದಾಖಲಿಸಿ.",
      descriptionLabel: "ವೆಚ್ಚದ ವಿವರ",
      categoryLabel: "ವರ್ಗ",
      amountLabel: "ಮೊತ್ತ (₹)",
      modeLabel: "ವಿಧಾನ",
      recordBtn: "ವೆಚ್ಚ ದಾಖಲಿಸಿ",
      saving: "ಉಳಿಸಲಾಗುತ್ತಿದೆ...",
      ledgerTitle: "ವೆಚ್ಚಗಳ ಖಾತೆ",
      showingPrefix: "ತೋರಿಸಲಾಗುತ್ತಿದೆ",
      entriesLabel: "ನಮೂದುಗಳು",
      totalLabel: "ಒಟ್ಟು",
      all: "ಎಲ್ಲಾ",
      titleCol: "ವಿವರ",
      timeCol: "ಸಮಯ",
      noExpenses: "ಈ ವರ್ಗದಲ್ಲಿ ಯಾವುದೇ ವೆಚ್ಚ ದಾಖಲಾಗಿಲ್ಲ.",
    },
    reports: {
      today: "ಇಂದು",
      last7Days: "ಕಳೆದ 7 ದಿನಗಳು",
      last30Days: "ಕಳೆದ 30 ದಿನಗಳು",
      exportTxCsv: "ವಹಿವಾಟು CSV ಡೌನ್‌ಲೋಡ್",
      exportInvCsv: "ದಾಸ್ತಾನು CSV ಡೌನ್‌ಲೋಡ್",
      exportUdhaarCsv: "ಸಾಲ CSV ಡೌನ್‌ಲೋಡ್",
      periodSales: "ಅವಧಿಯ ಮಾರಾಟ",
      grossProfit: "ಒಟ್ಟು ಲಾಭ",
      operatingExpenses: "ಅಂಗಡಿ ವೆಚ್ಚಗಳು",
      netProfit: "ನಿವ್ವಳ ಲಾಭ",
      dailyPnlTitle: "ದೈನಂದಿನ ಲಾಭ-ನಷ್ಟ ವಿವರ",
      dateCol: "ದಿನಾಂಕ",
      salesRevCol: "ಮಾರಾಟ ಆದಾಯ",
      bestSellersTitle: "ಹೆಚ್ಚು ಮಾರಾಟವಾಗುವ ಉತ್ಪನ್ನಗಳು",
      productCol: "ಉತ್ಪನ್ನ",
      qtySoldCol: "ಮಾರಾಟವಾದ ಪ್ರಮಾಣ",
      revenueCol: "ಆದಾಯ",
      profitCol: "ಲಾಭ",
      reorderReportTitle: "ಶಿಫಾರಸು ಮರುಆರ್ಡರ್ ವರದಿ",
      remainingCol: "ಉಳಿದ ದಾಸ್ತಾನು",
      thresholdCol: "ಕನಿಷ್ಠ ಮಿತಿ",
      suggestedOrderCol: "ಶಿಫಾರಸು ಆರ್ಡರ್",
      allHealthy: "ಎಲ್ಲಾ ವಸ್ತುಗಳು ಕನಿಷ್ಠ ಮಿತಿಗಿಂತ ಹೆಚ್ಚಿವೆ.",
      backendNoteTitle: "Python FastAPI ಮತ್ತು SQLite ಸಂಪರ್ಕ",
      backendNoteBody:
        "ಫ್ರಂಟ್‌ಎಂಡ್‌ನ ಎಲ್ಲಾ /api ವಿನಂತಿಗಳು http://127.0.0.1:8000 (ಅಥವಾ VITE_API_TARGET) ನಲ್ಲಿರುವ Python FastAPI + SQLite ಗೆ ಪ್ರಾಕ್ಸಿ ಆಗುತ್ತವೆ — ಡ್ಯಾಶ್‌ಬೋರ್ಡ್, ಒಳನೋಟಗಳು, ದಾಸ್ತಾನು, ಗ್ರಾಹಕರು, ಸಾಲ, ವಹಿವಾಟು, ವೆಚ್ಚ ಮತ್ತು ಧ್ವನಿ ಪಾರ್ಸ್ ಒಳಗೊಂಡಿವೆ.",
      resetDemoBtn: "ಡೆಮೋ ಡೇಟಾ ಮರುಹೊಂದಿಸಿ",
      confirmReset: "ಮರುಹೊಂದಿಸಲು ದೃಢೀಕರಿಸಿ",
      cancel: "ರದ್ದುಮಾಡಿ",
    },
  },
};
