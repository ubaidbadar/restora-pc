import { z } from 'zod';
import emailField from '../../utils/email_field';

const loginSchema = z.object({ email: emailField, password: z.string().min(1, 'Enter your password') });

export default loginSchema;
