import { Client } from 'pg';
import dotenv from 'dotenv';
dotenv.config();

let conn = (process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL).split('?')[0];
const client = new Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });

async function run() {
  await client.connect();
  const email = 'danielbarima235@gmail.com';
  console.log('🔍 Searching for user:', email);

  // 1. Find user in public.users
  const userRes = await client.query('SELECT * FROM public.users WHERE email = $1', [email]);
  let userId;

  if (userRes.rows.length === 0) {
    console.log('⚠️ User not in public.users, checking auth.users...');
    const authRes = await client.query('SELECT * FROM auth.users WHERE email = $1', [email]);
    if (authRes.rows.length === 0) {
      console.log('Creating new admin user in public.users...');
      const newIdRes = await client.query('SELECT gen_random_uuid() as id');
      userId = newIdRes.rows[0].id;
      await client.query(
        `INSERT INTO public.users (id, email, name, role, status, email_verified)
         VALUES ($1, $2, 'Daniel Barima', 'admin', 'active', true)`,
        [userId, email]
      );
      console.log('✅ Created user in public.users with ID:', userId);
    } else {
      const authUser = authRes.rows[0];
      userId = authUser.id;
      console.log('Found in auth.users:', userId);
      await client.query(
        `INSERT INTO public.users (id, email, name, role, status, email_verified)
         VALUES ($1, $2, $3, 'admin', 'active', true)
         ON CONFLICT (id) DO UPDATE SET role = 'admin', status = 'active', email_verified = true`,
        [userId, email, 'Daniel Barima']
      );
      console.log('✅ Upserted admin role in public.users for ID:', userId);
    }
  } else {
    userId = userRes.rows[0].id;
    console.log('Found user in public.users:', userId);
    await client.query(
      `UPDATE public.users
       SET role = 'admin', status = 'active', email_verified = true, updated_at = NOW()
       WHERE id = $1`,
      [userId]
    );
    console.log('✅ Updated role to admin for user:', userId);
  }

  // 2. Ensure Wallet exists
  const walletRes = await client.query('SELECT * FROM public.wallets WHERE user_id = $1', [userId]);
  if (walletRes.rows.length === 0) {
    await client.query(
      `INSERT INTO public.wallets (user_id, currency, main_balance, available_balance)
       VALUES ($1, 'USD', 10000, 10000)`,
      [userId]
    );
    console.log('✅ Created default wallet for user:', userId);
  } else {
    console.log('Wallet already exists for user:', userId);
  }

  // 3. Create or Update KYC record to approved
  const kycRes = await client.query('SELECT * FROM public.kyc WHERE user_id = $1', [userId]);
  if (kycRes.rows.length === 0) {
    await client.query(
      `INSERT INTO public.kyc (user_id, user_email, first_name, last_name, id_type, id_number, country, status, created_at, updated_at)
       VALUES ($1, $2, 'Daniel', 'Barima', 'passport', 'ADMIN12345', 'United States', 'approved', NOW(), NOW())`,
      [userId, email]
    );
    console.log('✅ Created & APPROVED new KYC record for user:', userId);
  } else {
    await client.query(
      `UPDATE public.kyc
       SET status = 'approved', updated_at = NOW()
       WHERE user_id = $1`,
      [userId]
    );
    console.log('✅ Updated existing KYC record to APPROVED for user:', userId);
  }

  // 4. Print final status summary
  const finalUser = await client.query('SELECT id, email, name, role, status FROM public.users WHERE id = $1', [userId]);
  const finalKyc = await client.query('SELECT id, user_id, user_email, status, updated_at FROM public.kyc WHERE user_id = $1', [userId]);

  console.log('\n🎉 Final Status Report:');
  console.log('User Record:', finalUser.rows[0]);
  console.log('KYC Record:', finalKyc.rows[0]);

  await client.end();
}

run().catch(console.error);
