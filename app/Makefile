EXPO_PUBLIC_API_BASE_URL := https://captainhook.tenehub.org/api
EXPO_PUBLIC_API_FALLBACK_BASE_URL := https://captainhook.mesh.tenehub.org/api

.PHONY: android-release android-bundle

android-release:
	cd android && \
	EXPO_PUBLIC_API_BASE_URL="$(EXPO_PUBLIC_API_BASE_URL)" \
	EXPO_PUBLIC_API_FALLBACK_BASE_URL="$(EXPO_PUBLIC_API_FALLBACK_BASE_URL)" \
	./gradlew assembleRelease

android-bundle:
	cd android && \
	EXPO_PUBLIC_API_BASE_URL="$(EXPO_PUBLIC_API_BASE_URL)" \
	EXPO_PUBLIC_API_FALLBACK_BASE_URL="$(EXPO_PUBLIC_API_FALLBACK_BASE_URL)" \
	./gradlew bundleRelease
