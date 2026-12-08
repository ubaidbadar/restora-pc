import { z } from 'zod';
import idListField from '../../../utils/id_list_field';

const printerSchema = z.object({
  prints: idListField.pipe(z.array(z.enum(['receipt', 'kitchen']))),
  categoryIds: idListField,
});

export default printerSchema;
