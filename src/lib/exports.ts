import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { EventRegistration, PublicCertificate } from '../types/ipsf.ts';

export function exportRegistrationsToExcel(
  rows: EventRegistration[],
  filename = 'ipsf-volunteer-hours.xlsx',
) {
  const formatted = rows.map((r) => ({
    ID: r.id,
    Volunteer: r.userName,
    Event: r.eventTitle,
    BranchID: r.orgBranchId || '-',
    DepartmentID: r.orgDepartmentId || '-',
    AttendanceStatus: r.status,
    QRVerified: r.qrVerified ? 'Yes' : 'No',
    HoursLogged: r.hoursLogged,
    ApprovalStatus: r.hoursStatus,
  }));
  const ws = XLSX.utils.json_to_sheet(formatted);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'VolunteerHours');
  XLSX.writeFile(wb, filename);
}

export function exportRegistrationsToCsv(
  rows: EventRegistration[],
  filename = 'ipsf-volunteer-hours.csv',
) {
  const headers = [
    'ID',
    'Volunteer',
    'Event',
    'BranchID',
    'DepartmentID',
    'Status',
    'QRVerified',
    'HoursLogged',
    'HoursStatus',
  ];
  const csvLines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.id,
        `"${(r.userName || '').replace(/"/g, '""')}"`,
        `"${(r.eventTitle || '').replace(/"/g, '""')}"`,
        r.orgBranchId || '',
        r.orgDepartmentId || '',
        r.status,
        r.qrVerified ? 'true' : 'false',
        r.hoursLogged,
        r.hoursStatus,
      ].join(','),
    ),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportHoursReportPdf(rows: EventRegistration[]) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 118, 110);
  doc.text('IPSF - Volunteer Service Hours Report', 15, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Generated: ${new Date().toISOString().slice(0, 16)} UTC`, 15, 27);
  doc.text(`Total Records: ${rows.length}`, 15, 32);

  let y = 44;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Volunteer', 15, y);
  doc.text('Event', 65, y);
  doc.text('Hours', 135, y);
  doc.text('Status', 160, y);
  doc.line(15, y + 2, 195, y + 2);
  y += 8;

  doc.setFont('helvetica', 'normal');
  for (const r of rows.slice(0, 32)) {
    if (y > 275) {
      doc.addPage();
      y = 20;
    }
    doc.text((r.userName || '-').slice(0, 24), 15, y);
    doc.text((r.eventTitle || '-').slice(0, 34), 65, y);
    doc.text(String(r.hoursLogged), 135, y);
    doc.text(r.hoursStatus.toUpperCase(), 160, y);
    y += 7;
  }

  doc.save('ipsf-volunteer-report.pdf');
}

export async function generateCertificatePdf(cert: PublicCertificate) {
  const verifyUrl = `${window.location.origin}/?verify=${encodeURIComponent(cert.verificationId)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 240,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' },
  });

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  // Outer Frame
  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(1.5);
  doc.rect(12, 12, 273, 186);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.rect(16, 16, 265, 178);

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 118, 110);
  doc.text('INTERNATIONAL PLATFORM FOR SMART VOLUNTEERING (IPSF)', 148.5, 36, {
    align: 'center',
  });

  doc.setFontSize(28);
  doc.setTextColor(15, 23, 42);
  doc.text('CERTIFICATE OF SERVICE', 148.5, 56, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(71, 85, 105);
  doc.text('This official digital credential is proudly awarded to', 148.5, 72, {
    align: 'center',
  });

  // Recipient
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(24);
  doc.setTextColor(15, 118, 110);
  doc.text(cert.recipientName, 148.5, 90, { align: 'center' });

  // Event & Hours
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(13);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `For successfully completing ${cert.hours} verified volunteer service hours in:`,
    148.5,
    108,
    { align: 'center' },
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(cert.eventTitleEn, 148.5, 120, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Branch: ${cert.branchNameEn || 'IPSF Global HQ'}  |  Status: ${cert.status.toUpperCase()}`,
    148.5,
    132,
    { align: 'center' },
  );

  // Verification Footer & QR
  doc.addImage(qrDataUrl, 'PNG', 230, 140, 38, 38);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('Verification ID:', 28, 154);
  doc.setFont('courier', 'bold');
  doc.text(cert.verificationId, 28, 161);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Verify online: ${verifyUrl}`, 28, 170);
  doc.text(`Issued by: ${cert.issuedBy || 'IPSF Global Governance'}`, 28, 177);

  doc.save(`${cert.verificationId}.pdf`);
}
