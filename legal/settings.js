// Per-site settings for the terms and refunds page. This is the only file in
// static/legal/ that differs between sites (see README.md here).
// An empty string shows on the page as a highlighted "to come" placeholder.
export default {
    siteName: 'Sudoku Print Studio',
    homeUrl: '../index.html',
    privacyUrl: '',

    // Who provides the site
    businessName: '',
    abn: '',
    contactEmail: '',

    // What people make with it, and what they may use it for
    materials: 'puzzles',
    permittedUse: 'classroom and personal use',

    // What is sold
    onSale: false,
    planName: '',
    billing: '',
    priceShownIn: '',
    cancelHow: '',
    hasAccountDeletion: false,

    // Decisions
    refundRule: '',          // e.g. a full sentence about refunds for unused time
    priceNotice: '',         // how much notice a price change gets

    updated: '27 December 2026',
};
