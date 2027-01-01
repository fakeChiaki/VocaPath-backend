import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { RegisterDto } from './register.dto.js';

async function passwordErrors(password: string) {
  const dto = plainToInstance(RegisterDto, { name: 'Ana', email: 'ana@test.com', password, confirmPassword: password });
  const errors = await validate(dto);
  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
}

describe('RegisterDto', () => {
  it.each(['solamenteletras', '1234567890'])('rechaza la contraseña "%s"', async (password) => {
    expect(await passwordErrors(password)).toEqual(['La contraseña debe incluir al menos una letra y un número']);
  });

  it.each(['password123', 'contraseña1'])('acepta la contraseña "%s"', async (password) => {
    expect(await passwordErrors(password)).toEqual([]);
  });
});
