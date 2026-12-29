package com.adient.firewall.service.impl;

import com.lowagie.text.Document;
import com.lowagie.text.DocumentException;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.Image;
import com.lowagie.text.Phrase;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.Barcode128;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.ColumnText;
import com.lowagie.text.pdf.PdfContentByte;
import com.lowagie.text.pdf.PdfWriter;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.stream.Collectors;

/** A5 label shared by inventory downloads and both Zebra print flows. */
final class ContainerLabelRenderer {
    private ContainerLabelRenderer() {}

    record Label(String title, String reference, String lot, String container, String context,
                 String count, String operator, String finished, String description, String barcode) {}

    static byte[] pdf(Label label) {
        try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            // A5 landscape: 210 x 148 mm (595 x 420 pt).
            Document document = new Document(new Rectangle(595, 420), 0, 0, 0, 0);
            PdfWriter writer = PdfWriter.getInstance(document, output);
            document.open();
            PdfContentByte canvas = writer.getDirectContent();
            BaseFont bold = BaseFont.createFont(BaseFont.HELVETICA_BOLD, BaseFont.WINANSI, false);
            String[] titleLines = label.title().split("\\n", 2);
            canvas.setLineWidth(1);
            canvas.rectangle(9, 9, 577, 402);
            canvas.stroke();
            text(canvas, bold, titleLines[0], 297.5f, 377, 23, true, 550);
            if (titleLines.length > 1) text(canvas, bold, titleLines[1], 297.5f, 348, 23, true, 550);
            rule(canvas, 326, 25, 570);
            rule(canvas, 32, 314, 314);
            String[] rows = {label.reference(), label.lot(), label.container(), label.context(),
                    label.operator(), label.finished()};
            int[] baselines = {288, 245, 202, 159, 116, 73};
            for (int i = 0; i < rows.length; i++) {
                text(canvas, bold, rows[i], 28, baselines[i], 13, false, 270);
                if (i < rows.length - 1) rule(canvas, baselines[i] - 21, 28, 297);
            }
            canvas.setLineWidth(1);
            float countBoxBottom = 240;
            canvas.rectangle(331, countBoxBottom, 233, 73);
            canvas.stroke();
            text(canvas, bold, "Pièces OK uniques :", 447.5f, 283, 16, true, 220);
            String count = label.count().replaceFirst("^Pièces OK uniques\\s*:\\s*", "");
            text(canvas, bold, count, 447.5f, 252, 26, true, 220);
            Barcode128 barcode = new Barcode128();
            barcode.setCode(label.barcode());
            barcode.setBarHeight(90);
            barcode.setX(1.2f);
            barcode.setFont(null);
            Image bars = barcode.createImageWithBarcode(canvas, null, null);
            bars.scaleToFit(190, 90);
            float barcodeBottom = countBoxBottom - 14 - bars.getScaledHeight();
            bars.setAbsolutePosition(447.5f - bars.getScaledWidth() / 2, barcodeBottom);
            document.add(bars);
            float barcodeTextBaseline = barcodeBottom - 19;
            text(canvas, bold, label.barcode(), 447.5f, barcodeTextBaseline, 16, true, 220);
            if (label.description() != null) {
                float commentBoxTop = Math.min(141, barcodeTextBaseline - 7);
                canvas.rectangle(325, 18, 245, commentBoxTop - 18);
                canvas.stroke();
                drawComment(canvas, bold, label.description(), commentBoxTop - 8);
            }
            document.close();
            return output.toByteArray();
        } catch (Exception error) {
            throw new IllegalStateException("Impossible de générer l’étiquette A5.", error);
        }
    }

    private static void drawComment(PdfContentByte canvas, BaseFont font, String description, float top)
            throws DocumentException {
        for (int size = 13; size >= 8; size--) {
            ColumnText comment = new ColumnText(canvas);
            comment.setSimpleColumn(new Phrase(description, new Font(font, size)),
                    331, 24, 564, top, size + 3, Element.ALIGN_LEFT);
            if (!ColumnText.hasMoreText(ColumnText.duplicate(comment).go(true))) {
                comment.go();
                return;
            }
        }
        throw new IllegalStateException("Le commentaire dépasse la zone prévue sur l’étiquette.");
    }

    static byte[] zpl(Label label) {
        return ("""
                ^XA
                ^PW812^LL1218^LH0,0^CI28
                ^FO40,70^A0N,42,42^FB732,2,10,C^FD%s^FS
                ^FO40,185^GB732,2,2^FS
                ^FO40,215^A0N,32,32^FB732,1,0,L^FD%s^FS
                ^FO40,275^GB732,2,2^FS
                ^FO40,300^A0N,32,32^FB732,1,0,L^FD%s^FS
                ^FO40,360^GB732,2,2^FS
                ^FO40,385^A0N,32,32^FB732,1,0,L^FD%s^FS
                ^FO40,445^GB732,2,2^FS
                ^FO40,470^A0N,28,28^FB732,2,4,L^FD%s^FS
                ^FO40,550^GB732,2,2^FS
                ^FO40,580^GB732,100,3^FS
                ^FO45,602^A0N,38,38^FB722,1,0,C^FD%s^FS
                ^FO40,710^A0N,30,30^FB732,1,0,L^FD%s^FS
                ^FO40,765^GB732,2,2^FS
                ^FO40,790^A0N,30,30^FB732,1,0,L^FD%s^FS
                ^FO40,845^GB732,2,2^FS
                ^FO95,%d^BY3^BCN,165,Y,N,N^FD%s^FS
                %s^XZ
                """.formatted(safe(label.title()), safe(label.reference()), safe(label.lot()),
                safe(label.container()), safe(label.context()), safe(label.count()),
                safe(label.operator()), safe(label.finished()),
                label.description() == null ? 910 : 898, safe(label.barcode()),
                label.description() == null ? "" : "^FO40,1105^GB732,107,2^FS\n^FO48,1110^A0N,15,10^FB716,6,1,L^FD"
                        + label.description().lines().map(ContainerLabelRenderer::safe)
                                .collect(Collectors.joining("\\&")) + "^FS\n"))
                .getBytes(StandardCharsets.UTF_8);
    }

    private static String safe(String value) {
        return value == null ? "" : value.replace('^', ' ').replace('~', ' ').replace('\n', ' ');
    }

    private static void rule(PdfContentByte canvas, float y, float x1, float x2) {
        canvas.setLineWidth(0.8f);
        canvas.moveTo(x1, y);
        canvas.lineTo(x2, y);
        canvas.stroke();
    }

    private static void text(PdfContentByte canvas, BaseFont font, String value, float x, float y,
                             float requestedSize, boolean centered, float maxWidth) {
        float size = requestedSize;
        while (size > 8 && font.getWidthPoint(value, size) > maxWidth) size -= 0.5f;
        canvas.beginText();
        canvas.setFontAndSize(font, size);
        canvas.setTextMatrix(centered ? x - font.getWidthPoint(value, size) / 2 : x, y);
        canvas.showText(value);
        canvas.endText();
    }
}
