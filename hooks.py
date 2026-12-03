def disable(**kwargs):
    from usr.plugins.device_canvas.helpers.runtime import cleanup
    cleanup()


uninstall = disable
