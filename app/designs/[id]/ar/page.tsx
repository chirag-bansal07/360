'use client';
import { useParams } from 'next/navigation';
import ArScreen from '@/components/ArScreen';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <ArScreen id={id} />;
}
