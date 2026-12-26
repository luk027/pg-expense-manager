import { useRouter } from 'expo-router';
import { useState } from 'react';
import { AuthForm } from '../../components/AuthForm';
import { TextField } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <AuthForm
      title="Welcome back"
      message="Sign in to see your room's expenses."
      submitLabel="Sign in"
      submit={() => login(email, password)}
      other={{ label: 'Create an account', onPress: () => router.replace('/register') }}
    >
      <TextField label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" inputMode="email" />
      <TextField label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
    </AuthForm>
  );
}
