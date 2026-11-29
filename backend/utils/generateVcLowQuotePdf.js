// utils/generateVcLowQuotePdf.js — Générateur PDF officiel Devis & Factures Éditeur VC LOW / DESKYWORK
// Sépare strictement les Honoraires VC LOW (soumis à remise groupée 10%-15% + TVA 19%)
// et le Budget Média Meta Ads (isolé, sans remise, jamais mélangé aux honoraires VC LOW).
const PDFDocument = require('pdfkit');

function fmtDT(v) {
  const n = Number(v || 0);
  if (!Number.isFinite(n)) return '0,000 DT';
  const fixed = n.toFixed(3);
  const [intPart, decPart] = fixed.split('.');
  const withSpaces = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${withSpaces},${decPart} DT`;
}

function fmtDateFr(d) {
  if (!d) return new Date().toLocaleDateString('fr-FR');
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return String(d);
  return parsed.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

const PLAN_LABELS = {
  essentiel: 'Pack Essentiel (Gestion complète)',
  pro: 'Pack Pro (Gestion complète + Visibilité Recommandé)',
  premium_custom: 'Pack Premium Sur Devis / À la Carte',
};

const STATUS_LABELS = {
  demande: 'Demande de devis',
  brouillon: 'Brouillon',
  emis: 'Émis',
  accepte: 'Accepté',
  facture: 'Facturé',
  paye: 'Payé',
  annule: 'Annulé',
};

/**
 * Génère un Buffer PDF A4 pour un devis ou une facture VC LOW / DESKYWORK.
 * @param {object} quote Enregistrement vclow_quotes_invoices
 * @returns {Promise<Buffer>}
 */
function generateVcLowQuotePDF(quote = {}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: 'A4', margin: 45 });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const isFacture = quote.doc_type === 'facture';
      const docTitle = isFacture ? 'FACTURE ÉDITEUR' : 'DEVIS COMMERCIAL';
      const numero = quote.numero || (isFacture ? 'DW-FAC-0001' : 'DW-DEV-0001');
      const statutLabel = STATUS_LABELS[quote.statut] || quote.statut || 'Émis';
      const pageW = doc.page.width;

      // ── Bandeau supérieur VC LOW / DESKYWORK ──────────────────────────────
      doc.rect(0, 0, pageW, 102).fill('#100f0d');
      doc.rect(0, 98, pageW, 4).fill('#f95d00');

      doc.fillColor('#f95d00').font('Helvetica-Bold').fontSize(22).text('DESKYWORK', 45, 24);
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5).text('ÉDITÉ PAR VC LOW · PLATEFORME COWORKING & CENTRES', 45, 52);
      doc.fillColor('#d4cec6').font('Helvetica').fontSize(8.5).text('Tunisie · contact@deskywork.tn · https://deskywork-jet.vercel.app', 45, 68);

      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(13).text(docTitle, 320, 24, { width: 230, align: 'right' });
      doc.fillColor('#f95d00').font('Helvetica-Bold').fontSize(11).text(numero, 320, 44, { width: 230, align: 'right' });
      doc.fillColor('#d4cec6').font('Helvetica').fontSize(8.5).text(`Émis le ${fmtDateFr(quote.created_at)} · Statut : ${statutLabel}`, 320, 64, { width: 230, align: 'right' });

      // ── Blocs Émetteur & Client ───────────────────────────────────────────
      let y = 122;
      doc.roundedRect(45, y, 242, 86, 6).fill('#f6f4f1');
      doc.fillColor('#f95d00').font('Helvetica-Bold').fontSize(8.5).text('ÉMETTEUR', 58, y + 12);
      doc.fillColor('#100f0d').font('Helvetica-Bold').fontSize(10.5).text('VC LOW — DESKYWORK', 58, y + 26);
      doc.fillColor('#4a4540').font('Helvetica').fontSize(8.8)
        .text('Solutions SaaS & Acquisition Digitale B2B', 58, y + 42)
        .text('TVA applicable : 19% · Frais installation : 0,000 DT', 58, y + 56)
        .text('Tunisie', 58, y + 70);

      doc.roundedRect(303, y, 247, 86, 6).fill('#f6f4f1');
      doc.fillColor('#f95d00').font('Helvetica-Bold').fontSize(8.5).text('ÉTABLISSEMENT CLIENT', 316, y + 12);
      doc.fillColor('#100f0d').font('Helvetica-Bold').fontSize(10.5).text(quote.client_nom || 'Client DeskyWork', 316, y + 26, { width: 220 });
      doc.fillColor('#4a4540').font('Helvetica').fontSize(8.8)
        .text(quote.client_ville ? `Ville : ${quote.client_ville}` : 'Tunisie', 316, y + 42)
        .text(quote.client_email ? `E-mail : ${quote.client_email}` : 'E-mail : —', 316, y + 56)
        .text(quote.client_telephone ? `Tél : ${quote.client_telephone}` : 'Offre : ' + (PLAN_LABELS[quote.plan_code] || quote.plan_code || 'Sur devis'), 316, y + 70);

      y += 104;

      // ── Badge offre sélectionnée ──────────────────────────────────────────
      doc.fillColor('#100f0d').font('Helvetica-Bold').fontSize(10)
        .text(`Offre retenue : ${PLAN_LABELS[quote.plan_code] || quote.plan_code || 'Premium Sur Devis'}`, 45, y);
      if (quote.auto_coupled_booking) {
        doc.fillColor('#15803d').font('Helvetica-Bold').fontSize(8.5)
          .text('✓ Couplage campagne 20j/30j : Module Réservation Seul offert automatiquement', 45, y + 15);
        y += 32;
      } else {
        y += 20;
      }

      // ── Tableau 1 : Honoraires & Services VC LOW ──────────────────────────
      const allLines = Array.isArray(quote.lignes) ? quote.lignes : [];
      const serviceLines = allLines.filter((l) => l.category !== 'budget_media' && l.code !== 'budget_media_meta');

      doc.rect(45, y, 505, 25).fill('#f95d00');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9);
      doc.text('PRESTATION / HONORAIRES VC LOW', 55, y + 8, { width: 350 });
      doc.text('MONTANT HT', 420, y + 8, { width: 120, align: 'right' });
      y += 25;

      if (serviceLines.length === 0) {
        doc.rect(45, y, 505, 28).fill('#faf9f7');
        doc.fillColor('#4a4540').font('Helvetica').fontSize(9).text('Prestation DeskyWork selon accord commercial', 55, y + 9);
        doc.fillColor('#100f0d').font('Helvetica-Bold').text(fmtDT(quote.service_subtotal_ht || 0), 420, y + 9, { width: 120, align: 'right' });
        y += 28;
      } else {
        serviceLines.forEach((line, idx) => {
          const rowH = line.note ? 38 : 26;
          if (y + rowH > 720) {
            doc.addPage();
            y = 50;
          }
          doc.rect(45, y, 505, rowH).fill(idx % 2 === 0 ? '#faf9f7' : '#ffffff');
          doc.fillColor('#100f0d').font('Helvetica-Bold').fontSize(9).text(line.label || line.code || 'Service', 55, y + 7, { width: 355 });
          if (line.note) {
            doc.fillColor('#6b6560').font('Helvetica').fontSize(7.8).text(line.note, 55, y + 21, { width: 355 });
          }
          const isZero = Number(line.amount_ht || 0) === 0;
          doc.fillColor(isZero ? '#15803d' : '#100f0d').font('Helvetica-Bold').fontSize(9.2)
            .text(isZero ? 'Inclus / Offert' : fmtDT(line.amount_ht), 420, y + 9, { width: 120, align: 'right' });
          y += rowH;
        });
      }

      y += 14;

      // ── Récapitulatif Honoraires VC LOW (HT / Remise / TVA / TTC) ─────────
      const subtotalHt = Number(quote.service_subtotal_ht || 0);
      const discountPct = Number(quote.discount_pct || 0);
      const discountAmt = Number(quote.discount_amount_ht || 0);
      const netHt = Number(quote.service_net_ht ?? (subtotalHt - discountAmt));
      const tvaPct = Number(quote.tva_pct ?? 19);
      const tvaAmt = Number(quote.tva_amount ?? (netHt * tvaPct / 100));
      const serviceTtc = Number(quote.service_ttc ?? (netHt + tvaAmt));
      const mediaBudgetHt = Number(quote.budget_media_ht || 0);
      const grandTotal = Number(quote.total_a_regler_ttc ?? (serviceTtc + mediaBudgetHt));

      const boxX = 285;
      const boxW = 265;
      const summaryHeight = discountPct > 0 ? 108 : 90;
      doc.roundedRect(boxX, y, boxW, summaryHeight, 6).fill('#f6f4f1');

      let sy = y + 10;
      const addSumRow = (label, value, bold = false, color = '#100f0d') => {
        doc.fillColor(color).font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9)
          .text(label, boxX + 12, sy, { width: 150 });
        doc.fillColor(color).font('Helvetica-Bold').fontSize(9)
          .text(value, boxX + 150, sy, { width: 103, align: 'right' });
        sy += 17;
      };

      addSumRow('Sous-total honoraires HT', fmtDT(subtotalHt));
      if (discountPct > 0 && discountAmt > 0) {
        addSumRow(`Remise groupée (-${discountPct}%)`, `- ${fmtDT(discountAmt)}`, false, '#15803d');
        addSumRow('Honoraires nets VC LOW HT', fmtDT(netHt), true);
      }
      addSumRow(`TVA (${tvaPct}%)`, fmtDT(tvaAmt));
      sy += 4;
      doc.rect(boxX, sy - 4, boxW, 24).fill('#100f0d');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5)
        .text('TOTAL HONORAIRES VC LOW TTC', boxX + 12, sy + 2, { width: 165 });
      doc.fillColor('#f95d00').font('Helvetica-Bold').fontSize(10)
        .text(fmtDT(serviceTtc), boxX + 160, sy + 2, { width: 93, align: 'right' });

      y += summaryHeight + 18;

      // ── Bloc strictement isolé : Budget Média Meta ────────────────────────
      if (mediaBudgetHt > 0) {
        if (y + 90 > 740) {
          doc.addPage();
          y = 50;
        }
        doc.roundedRect(45, y, 505, 68, 6).lineWidth(1.2).fillAndStroke('#fff7ed', '#f95d00');
        doc.fillColor('#c2410c').font('Helvetica-Bold').fontSize(9.5)
          .text('BUDGET MÉDIA PUBLICITAIRE META (FACEBOOK & INSTAGRAM) — STRICTEMENT ISOLÉ', 58, y + 11, { width: 350 });
        doc.fillColor('#4a4540').font('Helvetica').fontSize(8.2)
          .text(
            'Budget publicitaire pur destiné directement à Meta Ads. Jamais inclus dans les honoraires VC LOW et jamais soumis à la remise groupée.',
            58,
            y + 27,
            { width: 355 }
          );
        doc.fillColor('#100f0d').font('Helvetica-Bold').fontSize(12)
          .text(fmtDT(mediaBudgetHt), 420, y + 24, { width: 118, align: 'right' });
        y += 82;
      }

      // ── Total Général Estimé / À Régler ───────────────────────────────────
      if (y + 60 > 750) {
        doc.addPage();
        y = 50;
      }
      doc.roundedRect(45, y, 505, 36, 6).fill('#f95d00');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11)
        .text(mediaBudgetHt > 0 ? 'TOTAL GÉNÉRAL (HONORAIRES TTC + BUDGET MÉDIA ISOLÉ)' : 'TOTAL NET À RÉGLER TTC', 58, y + 11, { width: 350 });
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(12.5)
        .text(fmtDT(grandTotal), 410, y + 10, { width: 128, align: 'right' });
      y += 50;

      if (quote.notes) {
        doc.fillColor('#4a4540').font('Helvetica-Bold').fontSize(8.5).text('Notes & conditions :', 45, y);
        doc.fillColor('#4a4540').font('Helvetica').fontSize(8.5).text(String(quote.notes), 45, y + 13, { width: 505 });
        y += 38;
      }

      // ── Pied de page ──────────────────────────────────────────────────────
      const footerY = Math.max(y + 12, 748);
      doc.moveTo(45, footerY).lineTo(550, footerY).strokeColor('#e5e0d8').lineWidth(0.7).stroke();
      doc.fillColor('#736c65').font('Helvetica').fontSize(7.8).text(
        "VC LOW · DESKYWORK — Offres Essentiel & Pro : 1er mois d'essai gratuit, sans engagement, 0,000 DT de frais d'installation. " +
        "Règlement par virement bancaire, chèque ou espèces. Validité du devis : 30 jours.",
        45,
        footerY + 8,
        { width: 505, align: 'center' }
      );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = { generateVcLowQuotePDF };
