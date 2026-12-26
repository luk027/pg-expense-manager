import { useRouter } from 'expo-router';
import { useState } from 'react';
import { AuthForm } from '../../components/AuthForm';
import { TextField } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';

export default function RegisterScreen() {
  const router = useRouter();
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <AuthForm
      title="Create your account"
      message="Then set up your room, or join one with an invite."
      submitLabel="Create account"
      submit={() => register(name, email, password)}
      other={{ label: 'I already have an account', onPress: () => router.replace('/login') }}
    >
      <TextField label="Your name" value={name} onChangeText={setName} autoComplete="name" autoCapitalize="words" maxLength={100} />
      <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" inputMode="email" />
      <TextField label="Password" hint="At least 8 characters" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
    </AuthForm>
  );
}
