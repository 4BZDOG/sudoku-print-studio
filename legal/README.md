# Reusing the terms and refunds page

The page in this folder works on any static site. It needs no build step and
no other files from this repository.

1. Copy this folder into the other site, somewhere that is published.
2. Edit `settings.js` only: site name, links, business name, ABN, contact email,
   what is sold, refund rule and price notice. Empty values show as highlighted
   "to come" placeholders.
3. Link to `legal/terms.html` from the footer, the privacy page and wherever a
   paid plan is offered. `legal/terms.html#refunds` goes straight to refunds.
4. The other three files (`terms.html`, `terms.js`, `terms.css`) are shared. To
   change the wording, change it here and copy the files across again.

Before selling: fill every placeholder, set `onSale: true`, and remove the
`noindex` line from `terms.html`. Check the wording suits that site. It is not
legal advice.

The page is a module script, so open it through a web server, not from disk.
There is no privacy page in the folder, because what each site stores differs.
Leave `privacyUrl` empty if a site has none. For a site that sells nothing, leave
`planName` empty and the plan and refund wording is left out.
