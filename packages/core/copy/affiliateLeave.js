// The pop-up before Plot opens an affiliate sign-up link from a Where to watch
// chip (packages/core/signupLinks.js): web app and iPhone title pages, and the
// public title pages on theplot.tv. It carries the commission disclosure at the
// point of the click, right beside the link it is about (Savannah, 24 Dec 2026;
// it replaced a line under Where to watch). Its buttons are COMMON.continue and
// COMMON.cancel.
//
// The public title pages read this through the bundle in
// supabase/functions/_shared/signupLinks.generated.js (`pnpm run signup-links`).
export const AFFILIATE_LEAVE = {
  // `site` is where the link lands, SignupLink.opens: "Prime Video", also for
  // an add-on sold through it ("Paramount+ Amazon Channel").
  title: (site) => `Leaving Plot for ${site}`,
  message: 'Plot may earn a commission if you sign up. It doesn’t change the price you pay.',
};
