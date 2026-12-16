import { marginSchema, printerCalibrationSchema } from '../../../utils/receipt_calibration';
import { z } from 'zod';
import idListField from '../../../utils/id_list_field';

const printerSchema = z.object({
  calibration: printerCalibrationSchema.extend({ margins: marginSchema.optional() }),
  label: z.string().trim().min(1, 'Enter a printer name').max(30),
  width: z.coerce.number().pipe(z.union([z.literal(32), z.literal(48)])),
  prints: idListField.pipe(z.array(z.enum(['receipt', 'kitchen']))),
  categoryIds: idListField,
});

export default printerSchema;
