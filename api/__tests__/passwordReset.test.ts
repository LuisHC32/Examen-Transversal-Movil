import request from 'supertest';
import { createApp } from '../src/app';
import { setResetCodeGeneratorForTest } from '../src/controllers/authController';
import { pool } from '../src/db/pool';
import { closeTestPool, ensureTestDatabase, resetDatabase } from './helpers/db';

const app = createApp({ authRateLimitMax: 100 });

beforeAll(async () => {
  await ensureTestDatabase();
});

beforeEach(async () => {
  await resetDatabase();
  setResetCodeGeneratorForTest(null);
});

afterAll(async () => {
  setResetCodeGeneratorForTest(null);
  await closeTestPool();
});

describe('Recuperación de contraseña (/auth/forgot y /auth/reset)', () => {
  it('responde mensaje genérico 200 tanto si el correo existe como si no', async () => {
    await request(app).post('/auth/register').send({
      nombre: 'Elena Soto',
      email: 'elena@ejemplo.cl',
      password: 'Password123!',
    });

    const existsRes = await request(app).post('/auth/forgot').send({
      email: 'elena@ejemplo.cl',
    });
    const missingRes = await request(app).post('/auth/forgot').send({
      email: 'inexistente@ejemplo.cl',
    });

    expect(existsRes.status).toBe(200);
    expect(missingRes.status).toBe(200);
    expect(existsRes.body.message).toBe(missingRes.body.message);
    expect(JSON.stringify(existsRes.body)).not.toMatch(/\d{6}/);
  });

  it('permite restablecer la contraseña con código válido y rechaza reutilizar el mismo código', async () => {
    await request(app).post('/auth/register').send({
      nombre: 'Elena Soto',
      email: 'elena@ejemplo.cl',
      password: 'Password123!',
    });

    setResetCodeGeneratorForTest(() => '654321');
    await request(app).post('/auth/forgot').send({ email: 'elena@ejemplo.cl' });

    const resetOk = await request(app).post('/auth/reset').send({
      email: 'elena@ejemplo.cl',
      code: '654321',
      newPassword: 'NuevaPassword123!',
    });
    expect(resetOk.status).toBe(200);

    // El mismo código ya usado debe fallar
    const reuse = await request(app).post('/auth/reset').send({
      email: 'elena@ejemplo.cl',
      code: '654321',
      newPassword: 'OtraPassword123!',
    });
    expect(reuse.status).toBe(400);

    // Login con la nueva contraseña funciona y con la antigua falla
    const oldLogin = await request(app).post('/auth/login').send({
      email: 'elena@ejemplo.cl',
      password: 'Password123!',
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post('/auth/login').send({
      email: 'elena@ejemplo.cl',
      password: 'NuevaPassword123!',
    });
    expect(newLogin.status).toBe(200);
  });

  it('rechaza un código vencido con 400', async () => {
    const reg = await request(app).post('/auth/register').send({
      nombre: 'Elena Soto',
      email: 'elena@ejemplo.cl',
      password: 'Password123!',
    });

    setResetCodeGeneratorForTest(() => '112233');
    await request(app).post('/auth/forgot').send({ email: 'elena@ejemplo.cl' });

    await pool.query(
      `UPDATE password_resets SET expires_at = now() - interval '1 minute' WHERE user_id = $1`,
      [reg.body.user.id]
    );

    const res = await request(app).post('/auth/reset').send({
      email: 'elena@ejemplo.cl',
      code: '112233',
      newPassword: 'NuevaPassword123!',
    });
    expect(res.status).toBe(400);
  });

  it('invalida el código después de 5 intentos fallidos', async () => {
    await request(app).post('/auth/register').send({
      nombre: 'Elena Soto',
      email: 'elena@ejemplo.cl',
      password: 'Password123!',
    });

    setResetCodeGeneratorForTest(() => '987654');
    await request(app).post('/auth/forgot').send({ email: 'elena@ejemplo.cl' });

    for (let i = 0; i < 5; i += 1) {
      const fail = await request(app).post('/auth/reset').send({
        email: 'elena@ejemplo.cl',
        code: '000000',
        newPassword: 'NuevaPassword123!',
      });
      expect(fail.status).toBe(400);
    }

    // Incluso con el código correcto, el sexto intento debe fallar
    const blocked = await request(app).post('/auth/reset').send({
      email: 'elena@ejemplo.cl',
      code: '987654',
      newPassword: 'NuevaPassword123!',
    });
    expect(blocked.status).toBe(400);
  });
});
