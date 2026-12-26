'use client';
import { useParams } from 'next/navigation';
import SldScreen from '@/components/SldScreen';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <SldScreen id={id} />;
}
