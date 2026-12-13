import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CooperativeSettings,
  MeetingAttachmentItem,
  MeetingMinutesItem,
} from '../types';
import { formatBytes, formatDateLong } from './formatters';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeDocFilename(minutes: MeetingMinutesItem, ext: string): string {
  const slug = minutes.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return `notulen-${minutes.meetingDate}-${slug || 'rapat'}.${ext}`;
}

async function fetchImageForDocx(url: string): Promise<{
  bytes: Uint8Array;
  type: 'jpg' | 'png' | 'gif';
  width: number;
  height: number;
} | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const arrayBuffer = await blob.arrayBuffer();
    const mime = blob.type.toLowerCase();
    const type: 'jpg' | 'png' | 'gif' = mime.includes('png')
      ? 'png'
      : mime.includes('gif')
        ? 'gif'
        : 'jpg';

    const dims = await new Promise<{ w: number; h: number }>((resolve) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(blob);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve({ w: img.naturalWidth || 800, h: img.naturalHeight || 600 });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve({ w: 800, h: 600 });
      };
      img.src = objUrl;
    });

    const maxW = 460;
    const scale = dims.w > maxW ? maxW / dims.w : 1;
    return {
      bytes: new Uint8Array(arrayBuffer),
      type,
      width: Math.round(dims.w * scale),
      height: Math.round(dims.h * scale),
    };
  } catch {
    return null;
  }
}

async function fetchImageAsJpegDataUrl(url: string): Promise<{
  dataUrl: string;
  width: number;
  height: number;
} | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1000;
        const scale = img.naturalWidth > maxDim ? maxDim / img.naturalWidth : 1;
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objUrl);
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        URL.revokeObjectURL(objUrl);
        resolve({ dataUrl, width: w, height: h });
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        resolve(null);
      };
      img.src = objUrl;
    });
  } catch {
    return null;
  }
}

function multilineParagraphs(text: string): Paragraph[] {
  const lines = (text || '-').split('\n');
  return lines.map(
    (line) =>
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: line || ' ',
            size: 21,
            font: 'Calibri',
          }),
        ],
      })
  );
}

export async function exportMinutesToWord(
  minutes: MeetingMinutesItem,
  attachments: MeetingAttachmentItem[],
  settings: CooperativeSettings
): Promise<void> {
  const quorumText =
    minutes.quorumTotal && minutes.quorumTotal > 0
      ? `${minutes.attendeesCount} dari ${minutes.quorumTotal} peserta (${Math.round(
          (minutes.attendeesCount / minutes.quorumTotal) * 100
        )}%)`
      : `${minutes.attendeesCount} orang`;

  const metaRows: [string, string][] = [
    ['Nomor Notulen', minutes.minutesNumber],
    ['Jenis Rapat', minutes.meetingType],
    ['Hari / Tanggal', formatDateLong(minutes.meetingDate)],
    [
      'Waktu',
      `${minutes.startTime || '09:00'} – ${minutes.endTime || 'Selesai'} WIB`,
    ],
    ['Tempat', minutes.location],
    ['Pimpinan Rapat', minutes.chairperson],
    ['Notulis', minutes.notetaker],
    ['Kehadiran / Kuorum', quorumText],
    ['Status Pengesahan', minutes.status],
  ];

  const metaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: metaRows.map(
      ([label, value]) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              },
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: [
                    new TextRun({
                      text: label,
                      bold: true,
                      size: 20,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 70, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              },
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: [
                    new TextRun({
                      text: value,
                      size: 20,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
    ),
  });

  const children: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: settings.name.toUpperCase(),
          bold: true,
          size: 28,
          color: '0B4F3B',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 30 },
      children: [
        new TextRun({
          text: settings.legalNumber
            ? `Badan Hukum: ${settings.legalNumber}`
            : 'Koperasi Konsumen Serba Usaha Kabupaten Pacitan',
          size: 18,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      border: {
        bottom: { style: BorderStyle.DOUBLE, size: 12, color: '0B4F3B' },
      },
      children: [
        new TextRun({
          text: `${settings.address}${settings.phone ? ` · Telp: ${settings.phone}` : ''}${
            settings.email ? ` · Email: ${settings.email}` : ''
          }`,
          size: 18,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 200, after: 60 },
      children: [
        new TextRun({
          text: 'NOTULEN RAPAT',
          bold: true,
          size: 26,
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: minutes.title,
          bold: true,
          size: 22,
          color: '1E293B',
          font: 'Calibri',
        }),
      ],
    }),
    metaTable,
  ];

  const addSection = (heading: string, content?: string) => {
    if (!content || !content.trim()) return;
    children.push(
      new Paragraph({
        spacing: { before: 220, after: 80 },
        children: [
          new TextRun({
            text: heading,
            bold: true,
            size: 22,
            color: '0B4F3B',
            font: 'Calibri',
          }),
        ],
      })
    );
    children.push(...multilineParagraphs(content));
  };

  addSection('I. Unsur Peserta & Daftar Hadir', minutes.attendeesSummary);
  addSection('II. Susunan Acara / Pokok Bahasan', minutes.agendaItems);
  addSection('III. Jalannya Rapat & Pembahasan', minutes.discussionSummary);
  addSection(
    'IV. Rencana Kerja & Anggaran (RK / RAPB / SHU)',
    minutes.budgetWorkPlanSummary
  );
  addSection('V. Keputusan & Kesepakatan Rapat', minutes.decisions);

  const photos = attachments.filter((a) => a.kind === 'photo');
  const files = attachments.filter((a) => a.kind === 'file');

  if (files.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 220, after: 80 },
        children: [
          new TextRun({
            text: 'VI. Daftar Lampiran Dokumen',
            bold: true,
            size: 22,
            color: '0B4F3B',
            font: 'Calibri',
          }),
        ],
      })
    );
    files.forEach((f, idx) => {
      children.push(
        new Paragraph({
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: `${idx + 1}. ${f.name} (${formatBytes(f.size)})${
                f.caption ? ` — ${f.caption}` : ''
              }`,
              size: 20,
              font: 'Calibri',
            }),
          ],
        })
      );
    });
  }

  if (photos.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 220, after: 100 },
        children: [
          new TextRun({
            text: 'Dokumentasi Foto Rapat',
            bold: true,
            size: 22,
            color: '0B4F3B',
            font: 'Calibri',
          }),
        ],
      })
    );
    for (const photo of photos) {
      const imgData = await fetchImageForDocx(photo.url);
      if (imgData) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 80, after: 40 },
            children: [
              new ImageRun({
                data: imgData.bytes,
                transformation: {
                  width: imgData.width,
                  height: imgData.height,
                },
                type: imgData.type,
              }),
            ],
          })
        );
      }
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
          children: [
            new TextRun({
              text: photo.caption || photo.name,
              italics: true,
              size: 18,
              color: '475569',
              font: 'Calibri',
            }),
          ],
        })
      );
    }
  }

  // Signature table
  const signatureTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 300, after: 60 },
                children: [
                  new TextRun({ text: 'Mengetahui / Pimpinan Rapat,', size: 20, font: 'Calibri' }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 560, after: 20 },
                children: [
                  new TextRun({
                    text: minutes.chairperson,
                    bold: true,
                    underline: {},
                    size: 20,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: {
              top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 300, after: 60 },
                children: [
                  new TextRun({
                    text: `Pacitan, ${formatDateLong(minutes.meetingDate)}\nNotulis,`,
                    size: 20,
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 560, after: 20 },
                children: [
                  new TextRun({
                    text: minutes.notetaker,
                    bold: true,
                    underline: {},
                    size: 20,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  children.push(signatureTable);

  const doc = new Document({
    sections: [{ children }],
  });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, safeDocFilename(minutes, 'docx'));
}

export async function exportMinutesToPdf(
  minutes: MeetingMinutesItem,
  attachments: MeetingAttachmentItem[],
  settings: CooperativeSettings
): Promise<void> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Header Kop Surat
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(11, 79, 59);
  pdf.text(settings.name.toUpperCase(), pageWidth / 2, y, { align: 'center' });
  y += 5.5;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  if (settings.legalNumber) {
    pdf.text(`Badan Hukum: ${settings.legalNumber}`, pageWidth / 2, y, { align: 'center' });
    y += 4.5;
  }
  const contactLine = `${settings.address}${settings.phone ? ` · Telp: ${settings.phone}` : ''}${
    settings.email ? ` · ${settings.email}` : ''
  }`;
  const wrappedContact = pdf.splitTextToSize(contactLine, contentWidth);
  pdf.text(wrappedContact, pageWidth / 2, y, { align: 'center' });
  y += wrappedContact.length * 4 + 2;

  pdf.setDrawColor(11, 79, 59);
  pdf.setLineWidth(0.8);
  pdf.line(margin, y, pageWidth - margin, y);
  pdf.setLineWidth(0.25);
  pdf.line(margin, y + 1.2, pageWidth - margin, y + 1.2);
  y += 8;

  // Title
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(15, 23, 42);
  pdf.text('NOTULEN RAPAT', pageWidth / 2, y, { align: 'center' });
  y += 5.5;

  pdf.setFontSize(11);
  const titleLines = pdf.splitTextToSize(minutes.title, contentWidth);
  pdf.text(titleLines, pageWidth / 2, y, { align: 'center' });
  y += titleLines.length * 5 + 4;

  const quorumText =
    minutes.quorumTotal && minutes.quorumTotal > 0
      ? `${minutes.attendeesCount} dari ${minutes.quorumTotal} peserta (${Math.round(
          (minutes.attendeesCount / minutes.quorumTotal) * 100
        )}%)`
      : `${minutes.attendeesCount} orang`;

  autoTable(pdf, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.4, textColor: [15, 23, 42] },
    columnStyles: {
      0: { cellWidth: 46, fontStyle: 'bold', fillColor: [248, 250, 252] },
      1: { cellWidth: contentWidth - 46 },
    },
    body: [
      ['Nomor Notulen', minutes.minutesNumber],
      ['Jenis Rapat', minutes.meetingType],
      ['Hari / Tanggal', formatDateLong(minutes.meetingDate)],
      ['Waktu', `${minutes.startTime || '09:00'} – ${minutes.endTime || 'Selesai'} WIB`],
      ['Tempat', minutes.location],
      ['Pimpinan Rapat', minutes.chairperson],
      ['Notulis', minutes.notetaker],
      ['Kehadiran / Kuorum', quorumText],
      ['Status', minutes.status],
    ],
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = ((pdf as any).lastAutoTable?.finalY ?? y + 50) + 7;

  const ensureSpace = (needed: number) => {
    const pageH = pdf.internal.pageSize.getHeight();
    if (y + needed > pageH - 18) {
      pdf.addPage();
      y = 18;
    }
  };

  const addPdfSection = (heading: string, content?: string) => {
    if (!content || !content.trim()) return;
    ensureSpace(14);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(11, 79, 59);
    pdf.text(heading, margin, y);
    y += 5;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 41, 59);
    const lines = pdf.splitTextToSize(content, contentWidth);
    for (const line of lines) {
      ensureSpace(5.5);
      pdf.text(line, margin, y);
      y += 4.6;
    }
    y += 3.5;
  };

  addPdfSection('I. Unsur Peserta & Daftar Hadir', minutes.attendeesSummary);
  addPdfSection('II. Susunan Acara / Pokok Bahasan', minutes.agendaItems);
  addPdfSection('III. Jalannya Rapat & Pembahasan', minutes.discussionSummary);
  addPdfSection('IV. Rencana Kerja & Anggaran (RK / RAPB / SHU)', minutes.budgetWorkPlanSummary);
  addPdfSection('V. Keputusan & Kesepakatan Rapat', minutes.decisions);

  const files = attachments.filter((a) => a.kind === 'file');
  if (files.length > 0) {
    const fileLines = files
      .map(
        (f, i) =>
          `${i + 1}. ${f.name} (${formatBytes(f.size)})${f.caption ? ` — ${f.caption}` : ''}`
      )
      .join('\n');
    addPdfSection('VI. Lampiran Dokumen', fileLines);
  }

  const photos = attachments.filter((a) => a.kind === 'photo');
  if (photos.length > 0) {
    ensureSpace(16);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.5);
    pdf.setTextColor(11, 79, 59);
    pdf.text('Dokumentasi Foto Rapat', margin, y);
    y += 6;

    for (const photo of photos) {
      const img = await fetchImageAsJpegDataUrl(photo.url);
      if (img) {
        const targetW = Math.min(130, contentWidth);
        const targetH = (img.height / img.width) * targetW;
        ensureSpace(targetH + 12);
        const xOffset = margin + (contentWidth - targetW) / 2;
        pdf.addImage(img.dataUrl, 'JPEG', xOffset, y, targetW, targetH);
        y += targetH + 4;
      }
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(8.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(photo.caption || photo.name, pageWidth / 2, y, { align: 'center' });
      y += 7;
    }
  }

  // Signature block
  ensureSpace(34);
  y += 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  const leftCenter = margin + contentWidth * 0.25;
  const rightCenter = margin + contentWidth * 0.75;
  pdf.text('Pimpinan Rapat,', leftCenter, y, { align: 'center' });
  pdf.text(`Pacitan, ${formatDateLong(minutes.meetingDate)}`, rightCenter, y, { align: 'center' });
  y += 4.5;
  pdf.text('Notulis,', rightCenter, y, { align: 'center' });
  y += 18;
  pdf.setFont('helvetica', 'bold');
  pdf.text(minutes.chairperson, leftCenter, y, { align: 'center' });
  pdf.text(minutes.notetaker, rightCenter, y, { align: 'center' });

  pdf.save(safeDocFilename(minutes, 'pdf'));
}
