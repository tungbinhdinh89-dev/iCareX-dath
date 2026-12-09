import { useState } from "react"
import {
  Alert,
  Box,
  Button,
  DialogActions,
  DialogContent,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
} from "@mui/material"
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined"
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined"
import { Link } from "react-router"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { credentialsSchema, registrationNotice } from "@/lib/models/auth"
import { api } from "@/lib/apis/iCareXApi"
import { useGarage } from "@/lib/state/store"
import { usePreferences } from "@/lib/preferences/PreferencesProvider"

type Fields = { name: string; phone: string; email: string; password: string }

export default function AuthForm({
  initialMode = "login",
}: {
  initialMode?: "login" | "register"
}) {
  const { login, notify } = useGarage()
  const { t, localizeText } = usePreferences()
  const [mode, setMode] = useState(initialMode)
  const [show, setShow] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [emailUnavailable, setEmailUnavailable] = useState(false)
  const registering = mode === "register"
  const {
    register,
    handleSubmit,
    resetField,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({
    resolver: zodResolver(credentialsSchema(registering)),
    defaultValues: { name: "", phone: "", email: "", password: "" },
  })
  return (
    <Box
      component="form"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        setError("")
        setSuccess("")
        try {
          if (registering) {
            const result = await api.register(values)
            setEmailUnavailable(result.verificationEmailSent !== true)
            setSuccess(registrationNotice(result.verificationEmailSent === true))
            resetField("password")
            setMode("login")
          } else login(await api.login(values.email, values.password))
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Không thể thực hiện yêu cầu."
          setError(message)
          notify(message, "error")
        }
      })}
    >
      <DialogContent className="auth-content">
        <Box className="auth-intro">
          <Typography variant="h5" component="h2">
            {registering ? t("auth.registerTitle") : t("auth.loginTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {registering ? t("auth.registerSubtitle") : t("auth.loginSubtitle")}
          </Typography>
        </Box>
        <Box
          className="auth-fields"
          sx={{ display: "flex", flexDirection: "column", gap: 3 }}
        >
          {error && (
            <Alert severity="error" role="alert">
              {localizeText(error)}
            </Alert>
          )}
          {success && (
            <Alert severity={emailUnavailable ? "warning" : "success"}>
              {localizeText(success)}
            </Alert>
          )}
          {registering && (
            <>
              <TextField
                label={t("auth.fullName")}
                autoComplete="name"
                required
                {...register("name")}
                error={!!errors.name}
                helperText={localizeText(errors.name?.message)}
                disabled={isSubmitting}
              />
              <TextField
                label={t("auth.phone")}
                type="tel"
                autoComplete="tel"
                {...register("phone")}
                error={!!errors.phone}
                helperText={localizeText(errors.phone?.message) ?? t("common.optional")}
                disabled={isSubmitting}
              />
            </>
          )}
          <TextField
            label={t("auth.email")}
            type="email"
            autoComplete="username"
            required
            {...register("email")}
            error={!!errors.email}
            helperText={localizeText(errors.email?.message)}
            disabled={isSubmitting}
          />
          <TextField
            label={t("auth.password")}
            type={show ? "text" : "password"}
            autoComplete={registering ? "new-password" : "current-password"}
            required
            {...register("password")}
            error={!!errors.password}
            helperText={
              localizeText(errors.password?.message) ??
              (registering ? t("auth.passwordHint") : undefined)
            }
            disabled={isSubmitting}
            slotProps={{
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      type="button"
                      aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                      onClick={() => setShow(!show)}
                    >
                      {show ? (
                        <VisibilityOffOutlined />
                      ) : (
                        <VisibilityOutlined />
                      )}
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
          {!registering && (
            <Button
              component={Link}
              to="/forgot-password"
              size="small"
              sx={{ alignSelf: "flex-end" }}
            >
              {t("auth.forgotPassword")}
            </Button>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3, flexWrap: "wrap", gap: 1 }}>
        <Button
          disabled={isSubmitting}
          onClick={() => {
            setMode(registering ? "login" : "register")
            setError("")
            setSuccess("")
            clearErrors()
          }}
        >
          {registering ? t("auth.haveAccount") : t("auth.createAccount")}
        </Button>
        <Button variant="contained" type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? t("common.processing")
            : registering
              ? t("auth.createAccount")
              : t("auth.loginTitle")}
        </Button>
      </DialogActions>
    </Box>
  )
}
