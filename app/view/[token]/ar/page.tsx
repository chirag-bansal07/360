'use client';
import { useParams } from 'next/navigation';
import ArScreen from '@/components/ArScreen';

// Behind a shared 3D link: a customer can see the panels on their own roof without an account.
export default function Page() {
  const { token } = useParams<{ token: string }>();
  return <ArScreen share={token} />;
}
