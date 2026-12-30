// Pricing, terms, privacy and refund policy as plain HTML, for readers that do not run JavaScript
// (payment providers' website checks among them). The wording comes from the app's English texts, so the two
// cannot say different things: change it in i18n.service.ts, then run generate.mjs again.
import { readFileSync } from 'node:fs';

/** The English dictionary of src/app/services/i18n.service.ts. */
export function englishTexts(file) {
  const src = readFileSync(file, 'utf8');
  const start = src.search(/^const EN\b/m);
  const open = src.indexOf('{', src.indexOf('=', start));
  const end = src.slice(open).search(/^\}/m);
  if (start < 0 || end < 0) throw new Error('English texts not found in i18n.service.ts');
  const texts = new Function(`return ${src.slice(open, open + end + 1)}`)();
  return (key) => {
    if (!texts[key]) throw new Error(`missing English text: ${key}`);
    return texts[key];
  };
}

// Same prices and credits as the plans page and Creem (scripts/creem-setup.js in the API).
export const PLANS = [
  ['Free', '$0', 'Free forever', 'One try with one tool of your choice', 'Example homes to walk through'],
  ['Weekly', '$5.99', 'per week, renews automatically', '50 design credits a week (up to 10 a day)', '2 per week, up to 6 photos each'],
  ['Monthly', '$14.99', 'per month, renews automatically', '120 design credits a month (up to 10 a day)', '5 per month, up to 6 photos each'],
  ['Yearly', '$129.99', 'per year, renews automatically', '1,440 design credits a year (up to 10 a day)', '5 per month, up to 6 photos each'],
];

const MAIL = 'homesketchai@gmail.com';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const text = (s) =>
  esc(s)
    .replace(MAIL, `<a href="mailto:${MAIL}">${MAIL}</a>`);

export function legalPages(t) {
  const p = (key) => `<p>${text(t(key))}</p>`;
  const item = (key) => `<h3>${esc(t(`${key}_title`))}</h3>${p(`${key}_desc`)}`;
  const section = (title, ...body) => ({ title: esc(t(title)), body: body.join('') });
  const list = (keys) => `<ul>${keys.map((k) => `<li>${text(t(k))}</li>`).join('')}</ul>`;
  const n = (count, key) => Array.from({ length: count }, (_, i) => `${key}_${i + 1}`);
  const others = '<p><a href="/pricing">Pricing</a> · <a href="/terms">Terms of service</a> · <a href="/privacy">Privacy policy</a> · <a href="/refund-policy">Refund policy</a> · <a href="/acceptable-use">Acceptable use policy</a></p>';

  return [
    {
      slug: 'pricing', nav: 'Pricing', title: 'Pricing — HomeSketch AI',
      description: 'HomeSketch AI plans: try one AI tool for free, or get every tool, up to 10 designs a day and 3D tours of your own home from $5.99. Cancel anytime.',
      updated: null,
      intro: '<p>HomeSketch AI is an online interior and exterior design tool. Upload a photo of a room, a house exterior or a garden, choose a style, and get an AI redesign of your own space. You can also change walls, flooring and furniture, turn a sketch into a room image, and turn a floor plan and photos into a 3D home tour.</p>',
      sections: [
        {
          title: 'Plans',
          body: `<div style="overflow-x:auto"><table><thead><tr><th scope="col">Plan</th><th scope="col">Price (US dollars)</th><th scope="col">AI designs</th><th scope="col">3D home tours</th></tr></thead><tbody>${PLANS.map(([name, price, billing, designs, tours]) => `<tr><th scope="row">${name}</th><td><b>${price}</b> ${billing}</td><td>${designs}</td><td>${tours}</td></tr>`).join('')}</tbody></table></div><p><a class="btn" style="color:#f2f1ec" href="/tabs/subscription">Choose a plan →</a></p>`,
        },
        { title: 'What is included', body: '<ul><li>Every design tool and style, on every paid plan</li><li>Interior, exterior and garden redesigns from your photos</li><li>Wall, flooring and furniture changes, and an object eraser</li><li>3D home tours from a floor plan (experimental)</li><li>Use it on the website and in the app</li></ul><p>Each AI design uses one design credit. Your plan adds its credits to your account when you pay and again at each renewal; unused credits do not carry over to the next period. A request that our content check blocks, or that fails, uses no credit.</p><p>Access starts right after payment. Everything is delivered online; nothing is shipped.</p>' },
        { title: 'Payment and cancellation', body: `${p('terms.payments_desc')}<p>You can cancel auto-renew at any time from the plans page and keep your plan until the end of the period you paid for.</p>` },
        { title: esc(t('terms.refunds_title')), body: `${p('terms.refunds_desc')}${others}` },
      ],
    },
    {
      slug: 'terms', nav: 'Terms of service', title: 'Terms of Service — HomeSketch AI',
      description: 'The terms of service of HomeSketch AI: your account, plans and payments, refunds, your content and acceptable use.',
      updated: t('terms.last_updated'), intro: p('terms.intro'),
      sections: [
        section('terms.acceptance_title', p('terms.acceptance_desc')),
        section('terms.account_title', item('terms.account_resp'), item('terms.account_info')),
        section('terms.credits_title', item('terms.free_credits'), item('terms.paid_sub'), item('terms.payments'), item('terms.refunds')),
        section('terms.content_title', item('terms.ownership'), item('terms.generated')),
        section('terms.prohibited_title', list(n(8, 'terms.prohibited')), '<p>Every request is checked automatically before an image is made, and requests that break these rules are refused. The full rules are in our <a href="/acceptable-use">Acceptable use policy</a>.</p>'),
        section('terms.ip_title', p('terms.ip_desc')),
        section('terms.liability_title', p('terms.liability_desc')),
        section('terms.changes_title', p('terms.changes_desc')),
        section('terms.contact_title', p('terms.contact_desc'), `<p>${text(MAIL)}</p>`, others),
      ],
    },
    {
      slug: 'privacy', nav: 'Privacy policy', title: 'Privacy Policy — HomeSketch AI',
      description: 'How HomeSketch AI collects, uses and protects your information, including the photos you upload and your payments.',
      updated: t('privacy.last_updated'), intro: `<p>${esc(`${t('privacy.intro_prefix')} HomeSketch AI, ${t('privacy.intro_suffix')}`)}</p>`,
      sections: [
        section('privacy.collect_title', item('privacy.account_info'), item('privacy.uploaded_images'), item('privacy.usage_data'), item('privacy.device_info')),
        section('privacy.usage_title', list(n(6, 'privacy.usage_item'))),
        section('privacy.storage_title', p('privacy.storage_desc')),
        section('privacy.third_party_title', item('privacy.ai_processing'), item('privacy.payments')),
        section('privacy.rights_title', item('privacy.right_access'), item('privacy.right_correction'), item('privacy.right_deletion'), item('privacy.right_opt_out')),
        section('privacy.contact_title', p('privacy.contact_desc'), `<p>${text(MAIL)}</p>`, others),
      ],
    },
    {
      slug: 'acceptable-use', nav: 'Acceptable use policy', title: 'Acceptable Use Policy — HomeSketch AI',
      description: 'What you may not create with HomeSketch AI: no sexual or NSFW content, no deepfakes of real people, no hate or violence. Every request is checked first.',
      updated: t('terms.last_updated'),
      intro: '<p>HomeSketch AI is a home design tool. This policy says what you may and may not create or upload with it. It is part of our <a href="/terms">Terms of service</a>, and it applies to every tool, on the website and in the app, on free and paid plans.</p>',
      sections: [
        { title: 'What HomeSketch AI is for', body: '<p>Redesigning rooms, house exteriors and gardens from your own photos; trying furniture, walls and flooring in a room; turning sketches into room images; drawing floor plans and 3D home tours. Use it for homes, rooms, gardens, furniture and plans.</p>' },
        {
          title: 'What you must not create or upload',
          body: '<ul>'
            + '<li><b>Sexual or NSFW content of any kind:</b> nudity, sexual or sexually suggestive images, pornography, or anything made to arouse.</li>'
            + '<li><b>Anything involving minors</b> in a sexual, harmful or exploitative way.</li>'
            + '<li><b>Real people:</b> deepfakes, face swaps, or edits of a person\'s face or body. Photos of rooms with people in them are fine; changing those people is not.</li>'
            + '<li><b>Violence and harm:</b> gore, cruelty, self-harm, weapons made to threaten, or terrorist and extremist material.</li>'
            + '<li><b>Hate and harassment:</b> content that attacks people for their race, ethnicity, religion, gender, sexual orientation, disability or nationality, or that bullies or threatens someone.</li>'
            + '<li><b>Illegal or deceptive use:</b> anything unlawful, or AI images passed off as real photos of a property to mislead buyers or tenants.</li>'
            + '<li><b>Photos you have no right to use</b>, such as other people\'s private photos or copyrighted images.</li>'
            + '</ul><p>Trying to get around these rules, for example by rewording a refused request, is also forbidden.</p>',
        },
        { title: 'How we check', body: '<p>Every request is checked automatically by a content moderation service before an image is made, including requests that use a fixed style or only an uploaded photo. If the check refuses a request, no image is made and no design credit is used. If the check cannot run, no image is made either.</p>' },
        { title: 'What happens if you break this policy', body: `<p>We may refuse requests, remove results, and suspend or close accounts that break this policy, without a refund. We report illegal content, including any child sexual abuse material, to the authorities. To report misuse, write to ${text(MAIL)}.</p>` },
        { title: 'The AI behind HomeSketch AI', body: '<p>Images are made by third-party AI models (Google\'s Gemini). HomeSketch AI is an independent product and is not affiliated with or endorsed by Google.</p>' + others },
      ],
    },
    {
      slug: 'refund-policy', nav: 'Refund policy', title: 'Refund Policy — HomeSketch AI',
      description: 'When HomeSketch AI purchases can be refunded, how to ask for a refund, and how to cancel a subscription.',
      updated: t('terms.last_updated'), intro: p('terms.refunds_desc'),
      sections: [
        section('terms.payments_title', p('terms.payments_desc')),
        { title: 'Cancelling a subscription', body: '<p>You can cancel auto-renew at any time from the <a href="/tabs/subscription">plans page</a>. You keep your plan until the end of the period you paid for, and you are not charged again.</p>' },
        section('terms.contact_title', `<p>${text(MAIL)}</p>`, others),
      ],
    },
  ];
}
